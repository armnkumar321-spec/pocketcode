import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, asc, desc, eq, inArray, notExists, sql, type SQL } from 'drizzle-orm';
import { RUN_POLL_MS } from '@pocketcode/shared';
import {
  errorResponseSchema,
  idParams,
  listProblemsQuery,
  problemDetailSchema,
  problemListSchema,
  progressSchema,
  slugParams,
  submissionListQuery,
  submissionListSchema,
  submissionSchema,
  submitBody,
  submitResponse,
  tagListSchema,
  type Submission,
  type SubmissionSummary,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import {
  problemTags,
  problems,
  submissionResults,
  submissions,
  tags,
  testCases,
  userProblemStatus,
} from '../../db/schema';
import { errors } from '../../platform/errors';
import { requireUser } from '../../platform/session';
import { pollAfter } from '../execution/routes';
import { enqueueSubmission } from './judging';

const PAGE = 50;

/** "two su" → "two:* & su:*" (prefix search over the generated tsvector). */
function toTsQuery(q: string): string | null {
  const words = q.toLowerCase().match(/[a-z0-9]+/g);
  return words?.length ? words.map((w) => `${w}:*`).join(' & ') : null;
}

type SubmissionRow = typeof submissions.$inferSelect;
const toSummary = (s: SubmissionRow, slug: string): SubmissionSummary => ({
  id: s.id,
  problem: slug,
  languageId: s.languageId as SubmissionSummary['languageId'],
  verdict: s.verdict,
  passed: s.passedCount,
  total: s.totalCount,
  maxTimeMs: s.maxTimeMs,
  maxMemoryKb: s.maxMemoryKb,
  createdAt: s.createdAt.toISOString(),
});

export async function problemRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;
  const r = app.withTypeProvider<ZodTypeProvider>();

  /** Tag slugs per problem, for a page of problems. */
  const tagsFor = async (ids: string[]) => {
    if (!ids.length) return new Map<string, string[]>();
    const rows = await db
      .select({ problemId: problemTags.problemId, slug: tags.slug })
      .from(problemTags)
      .innerJoin(tags, eq(tags.id, problemTags.tagId))
      .where(inArray(problemTags.problemId, ids))
      .orderBy(asc(tags.slug));
    const map = new Map<string, string[]>();
    for (const row of rows) map.set(row.problemId, [...(map.get(row.problemId) ?? []), row.slug]);
    return map;
  };

  const statusFor = async (userId: string | undefined, ids: string[]) => {
    if (!userId || !ids.length) return new Map<string, 'solved' | 'attempted'>();
    const rows = await db
      .select({ problemId: userProblemStatus.problemId, status: userProblemStatus.status })
      .from(userProblemStatus)
      .where(and(eq(userProblemStatus.userId, userId), inArray(userProblemStatus.problemId, ids)));
    return new Map(rows.map((row) => [row.problemId, row.status]));
  };

  r.get('/tags', { schema: { tags: ['problems'], response: { 200: tagListSchema } } }, async () => {
    const rows = await db
      .select({ slug: tags.slug, name: tags.name, count: sql<number>`count(${problems.id})::int` })
      .from(tags)
      .innerJoin(problemTags, eq(problemTags.tagId, tags.id))
      .innerJoin(
        problems,
        and(eq(problems.id, problemTags.problemId), eq(problems.status, 'published')),
      )
      .groupBy(tags.slug, tags.name)
      .orderBy(asc(tags.slug));
    return { tags: rows };
  });

  r.get(
    '/problems',
    {
      schema: {
        tags: ['problems'],
        querystring: listProblemsQuery,
        response: { 200: problemListSchema, 400: errorResponseSchema },
      },
    },
    async (request) => {
      const { q, difficulty, status, cursor } = request.query;
      const userId = request.user?.id;
      const offset = cursor && /^\d+$/.test(cursor) ? Number(cursor) : 0;
      const where: SQL[] = [eq(problems.status, 'published')];
      if (difficulty) where.push(eq(problems.difficulty, difficulty));
      const tsq = q ? toTsQuery(q) : null;
      if (q && !tsq) return { problems: [], nextCursor: null };
      if (tsq) where.push(sql`${problems.search} @@ to_tsquery('simple', ${tsq})`);
      const tagSlugs =
        request.query.tags
          ?.split(',')
          .map((s) => s.trim())
          .filter(Boolean) ?? [];
      for (const slug of tagSlugs) {
        where.push(
          sql`exists (select 1 from ${problemTags} pt join ${tags} t on t.id = pt.tag_id where pt.problem_id = ${problems.id} and t.slug = ${slug})`,
        );
      }
      if (userId && status) {
        const mine = (s?: 'solved' | 'attempted') =>
          db
            .select({ one: sql`1` })
            .from(userProblemStatus)
            .where(
              and(
                eq(userProblemStatus.problemId, problems.id),
                eq(userProblemStatus.userId, userId),
                ...(s ? [eq(userProblemStatus.status, s)] : []),
              ),
            );
        if (status === 'unsolved') where.push(notExists(mine('solved')));
        else where.push(sql`exists (${mine(status)})`);
      }
      const rows = await db
        .select({
          id: problems.id,
          slug: problems.slug,
          title: problems.title,
          difficulty: problems.difficulty,
        })
        .from(problems)
        .where(and(...where))
        .orderBy(
          ...(tsq ? [desc(sql`ts_rank(${problems.search}, to_tsquery('simple', ${tsq}))`)] : []),
          asc(problems.difficulty),
          asc(problems.slug),
        )
        .limit(PAGE + 1)
        .offset(offset);
      const page = rows.slice(0, PAGE);
      const ids = page.map((p) => p.id);
      const [tagMap, statusMap] = await Promise.all([tagsFor(ids), statusFor(userId, ids)]);
      return {
        problems: page.map((p) => ({
          slug: p.slug,
          title: p.title,
          difficulty: p.difficulty,
          tags: tagMap.get(p.id) ?? [],
          status: statusMap.get(p.id) ?? null,
        })),
        nextCursor: rows.length > PAGE ? String(offset + PAGE) : null,
      };
    },
  );

  const publishedBySlug = async (slug: string) =>
    (
      await db
        .select()
        .from(problems)
        .where(and(eq(problems.slug, slug), eq(problems.status, 'published')))
        .limit(1)
    )[0];

  r.get(
    '/problems/:slug',
    {
      schema: {
        tags: ['problems'],
        params: slugParams,
        response: { 200: problemDetailSchema, 404: errorResponseSchema },
      },
    },
    async (request) => {
      const p = await publishedBySlug(request.params.slug);
      if (!p) throw errors.notFound();
      // Samples only. This is the one query that reads test cases for a client.
      const samples = await db
        .select({
          ordinal: testCases.ordinal,
          input: testCases.input,
          output: testCases.expectedOutput,
        })
        .from(testCases)
        .where(and(eq(testCases.problemId, p.id), eq(testCases.isSample, true)))
        .orderBy(asc(testCases.ordinal));
      const [tagMap, statusMap] = await Promise.all([
        tagsFor([p.id]),
        statusFor(request.user?.id, [p.id]),
      ]);
      return {
        slug: p.slug,
        title: p.title,
        difficulty: p.difficulty,
        tags: tagMap.get(p.id) ?? [],
        status: statusMap.get(p.id) ?? null,
        statementMd: p.statementMd,
        inputFormat: p.inputFormat,
        outputFormat: p.outputFormat,
        constraintsMd: p.constraintsMd,
        timeLimitMs: p.timeLimitMs,
        memoryLimitKb: p.memoryLimitKb,
        checker: p.checker,
        samples,
      };
    },
  );

  r.post(
    '/problems/:slug/submissions',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['problems'],
        params: slugParams,
        body: submitBody,
        response: {
          202: submitResponse,
          400: errorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          429: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      // An account is required to submit (Blueprint §15); guests can only run.
      const user = requireUser(request);
      const p = await publishedBySlug(request.params.slug);
      if (!p) throw errors.notFound();
      if (Buffer.byteLength(request.body.source) > 64 * 1024)
        throw errors.tooLarge('Source is limited to 64 KB', 'source');
      const id = await enqueueSubmission(
        deps,
        user.id,
        p,
        request.body.languageId,
        request.body.source,
      );
      return reply.status(202).send({ id, verdict: 'queued', pollAfterMs: RUN_POLL_MS[0] });
    },
  );

  r.get(
    '/submissions/:id',
    {
      schema: {
        tags: ['problems'],
        params: idParams,
        response: { 200: submissionSchema, 401: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request): Promise<Submission> => {
      const user = requireUser(request);
      const [row] = await db
        .select({ s: submissions, slug: problems.slug })
        .from(submissions)
        .innerJoin(problems, eq(problems.id, submissions.problemId))
        .where(and(eq(submissions.id, request.params.id), eq(submissions.userId, user.id)))
        .limit(1);
      if (!row) throw errors.notFound();
      const { s } = row;
      let firstFailed: Submission['firstFailed'] = null;
      if (s.firstFailedOrdinal !== null) {
        const [result] = await db
          .select({
            verdict: submissionResults.verdict,
            stdoutExcerpt: submissionResults.stdoutExcerpt,
          })
          .from(submissionResults)
          .where(
            and(
              eq(submissionResults.submissionId, s.id),
              eq(submissionResults.ordinal, s.firstFailedOrdinal),
            ),
          )
          .limit(1);
        // Only a *sample* failure may show its input and expected output (hidden tests stay hidden).
        const sample = s.firstFailedIsSample
          ? (
              await db
                .select({ input: testCases.input, expectedOutput: testCases.expectedOutput })
                .from(testCases)
                .where(
                  and(
                    eq(testCases.problemId, s.problemId),
                    eq(testCases.ordinal, s.firstFailedOrdinal),
                    eq(testCases.isSample, true),
                  ),
                )
                .limit(1)
            )[0]
          : undefined;
        firstFailed = {
          ordinal: s.firstFailedOrdinal,
          isSample: s.firstFailedIsSample ?? false,
          verdict: result?.verdict ?? s.verdict,
          message: sample ? s.firstFailedMessage : null,
          input: sample?.input ?? null,
          expectedOutput: sample?.expectedOutput ?? null,
          actualOutput: sample ? (result?.stdoutExcerpt ?? null) : null,
        };
      }
      const done = s.verdict !== 'queued' && s.verdict !== 'running';
      return {
        ...toSummary(s, row.slug),
        source: s.source,
        compileOutput: s.compileOutput,
        firstFailed,
        pollAfterMs: done ? null : pollAfter(s.createdAt),
      };
    },
  );

  r.get(
    '/submissions',
    {
      schema: {
        tags: ['problems'],
        querystring: submissionListQuery,
        response: { 200: submissionListSchema, 401: errorResponseSchema },
      },
    },
    async (request) => {
      const user = requireUser(request);
      const rows = await db
        .select({ s: submissions, slug: problems.slug })
        .from(submissions)
        .innerJoin(problems, eq(problems.id, submissions.problemId))
        .where(
          and(
            eq(submissions.userId, user.id),
            ...(request.query.problem ? [eq(problems.slug, request.query.problem)] : []),
          ),
        )
        .orderBy(desc(submissions.createdAt))
        .limit(100);
      return { submissions: rows.map((row) => toSummary(row.s, row.slug)) };
    },
  );

  r.get(
    '/me/progress',
    { schema: { tags: ['problems'], response: { 200: progressSchema, 401: errorResponseSchema } } },
    async (request) => {
      const user = requireUser(request);
      const published = eq(problems.status, 'published');
      const solvedJoin = and(
        eq(userProblemStatus.problemId, problems.id),
        eq(userProblemStatus.userId, user.id),
        eq(userProblemStatus.status, 'solved'),
      );
      const byDifficulty = await db
        .select({
          difficulty: problems.difficulty,
          total: sql<number>`count(*)::int`,
          solved: sql<number>`count(${userProblemStatus.problemId})::int`,
        })
        .from(problems)
        .leftJoin(userProblemStatus, solvedJoin)
        .where(published)
        .groupBy(problems.difficulty)
        .orderBy(asc(problems.difficulty));
      const byTag = await db
        .select({
          tag: tags.slug,
          total: sql<number>`count(*)::int`,
          solved: sql<number>`count(${userProblemStatus.problemId})::int`,
        })
        .from(tags)
        .innerJoin(problemTags, eq(problemTags.tagId, tags.id))
        .innerJoin(problems, and(eq(problems.id, problemTags.problemId), published))
        .leftJoin(userProblemStatus, solvedJoin)
        .groupBy(tags.slug)
        .orderBy(asc(tags.slug));
      const [counts] = await db
        .select({
          solved: sql<number>`count(*) filter (where ${userProblemStatus.status} = 'solved')::int`,
          attempted: sql<number>`count(*) filter (where ${userProblemStatus.status} = 'attempted')::int`,
        })
        .from(userProblemStatus)
        .where(eq(userProblemStatus.userId, user.id));
      return {
        solved: counts?.solved ?? 0,
        attempted: counts?.attempted ?? 0,
        byDifficulty,
        byTag,
      };
    },
  );
}
