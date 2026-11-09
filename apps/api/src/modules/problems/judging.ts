import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  RUN_LIMITS,
  SUBMIT_QUOTAS,
  getLanguage,
  type LanguageId,
  type RunResultJob,
  type SubmitJob,
} from '@pocketcode/shared';
import type { Deps } from '../../deps';
import type { Db } from '../../db/client';
import type { problems } from '../../db/schema';
import { submissionResults, submissions, testCases, userProblemStatus } from '../../db/schema';
import { newId, sha256 } from '../../platform/crypto';
import { errors } from '../../platform/errors';
import type { Redis } from '../../platform/redis';

type ProblemRow = typeof problems.$inferSelect;

const MB = 1024 * 1024;
const LOCK_TTL_MS = 5 * 60_000;
const lockKey = (userId: string) => `lock:submit:u:${userId}`;

/**
 * Limits for judging a problem in a language (Blueprint §10): CPU = problem limit × language
 * multiplier, wall = CPU × 2, memory = problem limit. The output cap follows the largest expected
 * answer (some reach several MB) so correct programs are never cut short.
 */
export function submitLimits(
  problem: ProblemRow,
  languageId: LanguageId,
  maxExpectedBytes: number,
) {
  const cpuMs = Math.round(problem.timeLimitMs * getLanguage(languageId).timeMultiplier);
  const outputBytes = Math.min(
    8 * MB,
    Math.max(RUN_LIMITS.outputKillBytes, 2 * maxExpectedBytes + 64 * 1024),
  );
  return {
    ...RUN_LIMITS,
    cpuMs,
    wallMs: cpuMs * 2,
    memoryKb: problem.memoryLimitKb,
    outputReturnBytes: outputBytes,
    outputKillBytes: outputBytes,
  };
}

const fileNameFor = (languageId: LanguageId) =>
  languageId === 'java' ? 'Main.java' : `main.${getLanguage(languageId).fileExt}`;

/** Creates a submission and queues it with every test. One at a time per user; 100 a day. */
export async function enqueueSubmission(
  { db, redis, submitQueue }: Pick<Deps, 'db' | 'redis' | 'submitQueue'>,
  userId: string,
  problem: ProblemRow,
  languageId: LanguageId,
  source: string,
): Promise<string> {
  const id = newId();
  const locked = await redis.set(lockKey(userId), id, 'PX', LOCK_TTL_MS, 'NX');
  if (!locked) throw errors.quota('A submission is already being judged', { reason: 'concurrent' });
  try {
    const dayKey = `q:submit:u:${userId}:${new Date().toISOString().slice(0, 10)}`;
    const [[, count]] = (await redis.multi().incr(dayKey).expire(dayKey, 90_000, 'NX').exec()) as [
      [null, number],
      unknown,
    ];
    if (count > SUBMIT_QUOTAS.userPerDay) {
      await redis.decr(dayKey);
      throw errors.quota('Daily submission limit reached', {
        reason: 'daily',
        limit: SUBMIT_QUOTAS.userPerDay,
      });
    }
    const tests = await db
      .select({
        ordinal: testCases.ordinal,
        isSample: testCases.isSample,
        input: testCases.input,
        expectedOutput: testCases.expectedOutput,
      })
      .from(testCases)
      .where(eq(testCases.problemId, problem.id))
      .orderBy(asc(testCases.ordinal));
    const maxExpected = tests.reduce((m, t) => Math.max(m, Buffer.byteLength(t.expectedOutput)), 0);
    await db.insert(submissions).values({
      id,
      userId,
      problemId: problem.id,
      languageId,
      source,
      sourceHash: sha256(source),
      totalCount: tests.length,
    });
    const job: SubmitJob = {
      submissionId: id,
      languageId,
      fileName: fileNameFor(languageId),
      source,
      limits: submitLimits(problem, languageId, maxExpected),
      checker: problem.checker,
      floatEpsilon: problem.floatEpsilon,
      tests,
    };
    await submitQueue.add('submit', job, { jobId: id });
    return id;
  } catch (err) {
    await releaseSubmitLock(redis, userId, id);
    throw err;
  }
}

export async function releaseSubmitLock(redis: Redis, userId: string, submissionId: string) {
  await redis.eval(
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
    1,
    lockKey(userId),
    submissionId,
  );
}

export async function markSubmissionRunning(
  db: Db,
  submissionId: string,
  provider: string,
  at: string,
) {
  await db
    .update(submissions)
    .set({ verdict: 'running', provider, startedAt: new Date(at) })
    .where(and(eq(submissions.id, submissionId), eq(submissions.verdict, 'queued')));
}

/**
 * Records a judged submission: per-test results, the summary, and the user's progress.
 * Idempotent: only a queued/running submission is updated.
 */
export async function applySubmissionOutcome(
  db: Db,
  redis: Redis,
  msg: Extract<RunResultJob, { type: 'submission-completed' }>,
): Promise<void> {
  const { outcome } = msg;
  const userId = await db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.id, msg.submissionId),
          inArray(submissions.verdict, ['queued', 'running']),
        ),
      )
      .for('update')
      .limit(1);
    if (!sub) return null;

    const tests = await tx
      .select({ id: testCases.id, ordinal: testCases.ordinal, isSample: testCases.isSample })
      .from(testCases)
      .where(eq(testCases.problemId, sub.problemId));
    const byOrdinal = new Map(tests.map((t) => [t.ordinal, t]));
    const rows = outcome.results
      .map((r) => {
        const test = byOrdinal.get(r.ordinal);
        if (!test) return null;
        return {
          id: newId(),
          submissionId: sub.id,
          testCaseId: test.id,
          ordinal: r.ordinal,
          verdict: r.verdict,
          timeMs: r.timeMs,
          memoryKb: r.memoryKb,
          // Never store output for hidden tests, whatever the worker sent.
          stdoutExcerpt: test.isSample ? (r.stdoutExcerpt ?? null) : null,
        };
      })
      .filter((r) => r !== null);
    if (rows.length) await tx.insert(submissionResults).values(rows);

    const failed = outcome.verdict === 'AC' ? undefined : outcome.results.at(-1);
    const failedTest = failed ? byOrdinal.get(failed.ordinal) : undefined;
    const times = outcome.results.map((r) => r.timeMs).filter((t): t is number => t !== null);
    const mems = outcome.results.map((r) => r.memoryKb).filter((m): m is number => m !== null);
    await tx
      .update(submissions)
      .set({
        verdict: outcome.verdict,
        passedCount: outcome.results.filter((r) => r.verdict === 'AC').length,
        maxTimeMs: times.length ? Math.max(...times) : null,
        maxMemoryKb: mems.length ? Math.max(...mems) : null,
        firstFailedOrdinal: failed?.ordinal ?? null,
        firstFailedIsSample: failedTest?.isSample ?? null,
        firstFailedMessage: failedTest?.isSample ? (failed?.message ?? null) : null,
        compileOutput: outcome.compileOutput.slice(0, RUN_LIMITS.outputReturnBytes),
        provider: msg.provider,
        completedAt: new Date(msg.at),
      })
      .where(eq(submissions.id, sub.id));

    // Progress: solved on the first AC (keeps that submission as the best), attempted otherwise.
    if (outcome.verdict === 'AC') {
      await tx
        .insert(userProblemStatus)
        .values({
          userId: sub.userId,
          problemId: sub.problemId,
          status: 'solved',
          firstSolvedAt: new Date(msg.at),
          bestSubmissionId: sub.id,
        })
        .onConflictDoUpdate({
          target: [userProblemStatus.userId, userProblemStatus.problemId],
          set: {
            status: 'solved',
            firstSolvedAt: sql`coalesce(${userProblemStatus.firstSolvedAt}, excluded.first_solved_at)`,
            bestSubmissionId: sql`coalesce(${userProblemStatus.bestSubmissionId}, excluded.best_submission_id)`,
          },
        });
    } else {
      await tx
        .insert(userProblemStatus)
        .values({ userId: sub.userId, problemId: sub.problemId, status: 'attempted' })
        .onConflictDoNothing();
    }
    return sub.userId;
  });
  if (userId) await releaseSubmitLock(redis, userId, msg.submissionId);
}
