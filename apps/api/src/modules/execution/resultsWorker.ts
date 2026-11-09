import { Worker, type ConnectionOptions } from 'bullmq';
import { and, eq, inArray, lt, ne } from 'drizzle-orm';
import { QUEUES, RUN_LIMITS, type RunResultJob } from '@pocketcode/shared';
import type { Db } from '../../db/client';
import { executions } from '../../db/schema';
import type { Redis } from '../../platform/redis';
import { applySubmissionOutcome, markSubmissionRunning } from '../problems/judging';
import { releaseRunLock } from './quota';

const STALE_AFTER_MS = 2 * 60 * 1000;
/** Blueprint §8: run outputs are purged after 7 days. */
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const cap = (s: string) => {
  const buf = Buffer.from(s);
  return buf.length <= RUN_LIMITS.outputReturnBytes
    ? { text: s, cut: false }
    : { text: buf.subarray(0, RUN_LIMITS.outputReturnBytes).toString('utf8'), cut: true };
};

const ownerOf = (row: { userId: string | null; guestKey: string | null }) =>
  row.userId ? `u:${row.userId}` : `g:${row.guestKey}`;

/**
 * The execution VM cannot reach Sentry (no outbound internet, infra/judge0), so the API reports
 * its failures: a run that ended in internal_error or a submission judged IE means the execution
 * tier broke after retries. Ids and provider only; details stay in the exec-adapter's own logs.
 */
export function executionFailure(
  msg: RunResultJob,
): { message: string; context: { task: string; id: string; provider: string } } | null {
  if (msg.type === 'completed' && msg.result.outcome === 'internal_error')
    return {
      message: 'Run ended in internal_error',
      context: { task: 'exec-run', id: msg.executionId, provider: msg.provider },
    };
  if (msg.type === 'submission-completed' && msg.outcome.verdict === 'IE')
    return {
      message: 'Submission judged IE (internal error)',
      context: { task: 'exec-submission', id: msg.submissionId, provider: msg.provider },
    };
  return null;
}

/**
 * Applies any message from the exec-adapter. Idempotent: a completed run or submission is
 * never overwritten by a late duplicate.
 */
export async function applyRunResult(db: Db, redis: Redis, msg: RunResultJob): Promise<void> {
  if (msg.type === 'submission-started')
    return markSubmissionRunning(db, msg.submissionId, msg.provider, msg.at);
  if (msg.type === 'submission-completed') return applySubmissionOutcome(db, redis, msg);
  if (msg.type === 'started') {
    await db
      .update(executions)
      .set({ status: 'running', startedAt: new Date(msg.at), provider: msg.provider })
      .where(and(eq(executions.id, msg.executionId), eq(executions.status, 'queued')));
    return;
  }
  const out = cap(msg.result.stdout);
  const err = cap(msg.result.stderr);
  const compile = cap(msg.result.compileOutput);
  const [row] = await db
    .update(executions)
    .set({
      status: 'completed',
      outcome: msg.result.outcome,
      stdout: out.text,
      stderr: err.text,
      compileOutput: compile.text,
      exitCode: msg.result.exitCode,
      timeMs: msg.result.timeMs,
      memoryKb: msg.result.memoryKb,
      truncated: msg.result.truncated || out.cut || err.cut || compile.cut,
      provider: msg.provider,
      completedAt: new Date(msg.at),
    })
    .where(and(eq(executions.id, msg.executionId), ne(executions.status, 'completed')))
    .returning({ userId: executions.userId, guestKey: executions.guestKey });
  if (row) await releaseRunLock(redis, ownerOf(row), msg.executionId);
}

/** Marks runs that never got a result as internal errors, and purges old runs. */
export async function sweepRuns(
  db: Db,
  redis: Redis,
  now = Date.now(),
): Promise<{ stale: number; purged: number }> {
  const stale = await db
    .update(executions)
    .set({
      status: 'completed',
      outcome: 'internal_error',
      stderr: 'The run did not finish. Please try again.',
      completedAt: new Date(now),
    })
    .where(
      and(
        inArray(executions.status, ['queued', 'running']),
        lt(executions.createdAt, new Date(now - STALE_AFTER_MS)),
      ),
    )
    .returning({ id: executions.id, userId: executions.userId, guestKey: executions.guestKey });
  for (const row of stale) await releaseRunLock(redis, ownerOf(row), row.id);
  const purged = await db
    .delete(executions)
    .where(lt(executions.createdAt, new Date(now - RETENTION_MS)))
    .returning({ id: executions.id });
  return { stale: stale.length, purged: purged.length };
}

export function startResultsWorker(
  db: Db,
  redis: Redis,
  connection: ConnectionOptions,
  prefix: string,
) {
  return new Worker<RunResultJob>(QUEUES.runResults, (job) => applyRunResult(db, redis, job.data), {
    connection,
    prefix,
    concurrency: 8,
  });
}
