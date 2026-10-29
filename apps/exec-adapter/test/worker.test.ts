import { randomUUID } from 'node:crypto';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { afterAll, describe, expect, it } from 'vitest';
import {
  QUEUES,
  RUN_LIMITS,
  redisConnectionOptions,
  type ProviderResult,
  type RunJob,
  type RunResultJob,
} from '@pocketcode/shared';
import type { ExecutionProvider } from '../src/provider';
import { ProviderError } from '../src/provider';
import { createRunWorker } from '../src/worker';

/** Uses the local compose Redis (or REDIS_URL); skipped when none is reachable. */
const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:63790';
const connection = redisConnectionOptions(url);
async function redisReachable(): Promise<boolean> {
  const q = new Queue('ping', { connection: { ...connection, retryStrategy: () => null } });
  try {
    await Promise.race([
      q.waitUntilReady(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    await q.close().catch(() => {});
  }
}
const reachable = await redisReachable();
if (!reachable) console.warn(`Redis not reachable at ${url}: worker test skipped`);

const ok: ProviderResult = {
  outcome: 'ok',
  stdout: 'hi\n',
  stderr: '',
  compileOutput: '',
  exitCode: 0,
  timeMs: 1,
  memoryKb: 1,
  truncated: false,
};

/** Runs report by executionId, submissions by submissionId. */
const idOf = (m: RunResultJob) => ('executionId' in m ? m.executionId : m.submissionId);

describe.skipIf(!reachable)('run worker', () => {
  const prefix = `t${randomUUID().slice(0, 8)}`;
  const runs = new Queue<RunJob>(QUEUES.runs, { connection, prefix });
  const received: RunResultJob[] = [];
  const collector = new Worker<RunResultJob>(
    QUEUES.runResults,
    async (job) => void received.push(job.data),
    { connection, prefix },
  );
  let calls = 0;
  const provider: ExecutionProvider = {
    name: 'fake',
    health: async () => true,
    runBatch: async () => [],
    run: async (req) => {
      calls++;
      if (req.source === 'flaky' && calls === 1) throw new ProviderError('docker hiccup');
      if (req.source === 'broken') throw new ProviderError('always down');
      return ok;
    },
  };
  const runner = createRunWorker({ provider, connection, prefix, concurrency: 1 });
  const events = new QueueEvents(QUEUES.runs, { connection, prefix });

  afterAll(async () => {
    await runner.close();
    await collector.close();
    await events.close();
    await runs.obliterate({ force: true });
    await runs.close();
  });

  const job = (source: string): RunJob => ({
    executionId: randomUUID(),
    languageId: 'python3',
    fileName: 'main.py',
    source,
    stdin: '',
    limits: { ...RUN_LIMITS },
  });
  const until = async (pred: () => boolean) => {
    for (let i = 0; i < 100 && !pred(); i++) await new Promise((r) => setTimeout(r, 50));
  };

  it('reports started then completed for a run', async () => {
    const j = job('print("hi")');
    await runs.add('run', j, { jobId: j.executionId });
    await until(() => received.filter((m) => idOf(m) === j.executionId).length === 2);
    const mine = received.filter((m) => idOf(m) === j.executionId);
    expect(mine.map((m) => m.type)).toEqual(['started', 'completed']);
    expect(mine[1]).toMatchObject({ provider: 'fake', result: ok });
  });

  it('retries an infrastructure failure, then reports internal_error on the last attempt', async () => {
    calls = 0;
    const flaky = job('flaky');
    await runs.add('run', flaky, { jobId: flaky.executionId, attempts: 2 });
    await until(() =>
      received.some((m) => idOf(m) === flaky.executionId && m.type === 'completed'),
    );
    expect(
      received.find((m) => idOf(m) === flaky.executionId && m.type === 'completed'),
    ).toMatchObject({ result: ok });

    const broken = job('broken');
    await runs.add('run', broken, { jobId: broken.executionId, attempts: 2 });
    await until(() =>
      received.some((m) => idOf(m) === broken.executionId && m.type === 'completed'),
    );
    const done = received.find((m) => idOf(m) === broken.executionId && m.type === 'completed');
    expect(done).toMatchObject({ result: { outcome: 'internal_error' } });
  });
});
