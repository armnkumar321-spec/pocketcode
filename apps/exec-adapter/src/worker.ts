import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { QUEUES, type ProviderResult, type RunJob, type RunResultJob } from '@pocketcode/shared';
import type { ExecutionProvider } from './provider';

/** Blueprint §10: job timeout 30 s, whatever the provider does. */
export const JOB_TIMEOUT_MS = 30_000;

const internalError = (message: string): ProviderResult => ({
  outcome: 'internal_error',
  stdout: '',
  stderr: message,
  compileOutput: '',
  exitCode: null,
  timeMs: null,
  memoryKb: null,
  truncated: false,
});

/**
 * Consumes `runs`, executes through the provider, and reports on `run-results`. This process has
 * queue credentials only: no database, no API secrets (Blueprint §10 security checklist).
 */
export function createRunWorker(opts: {
  provider: ExecutionProvider;
  connection: ConnectionOptions;
  prefix: string;
  concurrency: number;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}) {
  const { provider, connection, prefix } = opts;
  const log = opts.log ?? (() => {});
  const results = new Queue<RunResultJob>(QUEUES.runResults, {
    connection,
    prefix,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 200 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  });
  const report = (msg: RunResultJob) => results.add(msg.type, msg);

  const worker = new Worker<RunJob>(
    QUEUES.runs,
    async (job) => {
      const { executionId } = job.data;
      await report({
        type: 'started',
        executionId,
        provider: provider.name,
        at: new Date().toISOString(),
      });
      const signal = AbortSignal.timeout(JOB_TIMEOUT_MS);
      try {
        const result = await provider.run(job.data, signal);
        await report({
          type: 'completed',
          executionId,
          provider: provider.name,
          at: new Date().toISOString(),
          result,
        });
        log('run completed', { executionId, outcome: result.outcome, timeMs: result.timeMs });
      } catch (err) {
        const attempts = job.opts.attempts ?? 1;
        const final = job.attemptsMade + 1 >= attempts;
        log('run failed', { executionId, final, error: (err as Error).message });
        // Infrastructure failure: let BullMQ retry, and on the last attempt tell the user.
        if (!final) throw err;
        await report({
          type: 'completed',
          executionId,
          provider: provider.name,
          at: new Date().toISOString(),
          result: internalError('The code runner had a problem. Please try again.'),
        });
      }
    },
    { connection, prefix, concurrency: opts.concurrency, lockDuration: JOB_TIMEOUT_MS + 15_000 },
  );

  return {
    worker,
    results,
    async close() {
      await worker.close();
      await results.close();
    },
  };
}
