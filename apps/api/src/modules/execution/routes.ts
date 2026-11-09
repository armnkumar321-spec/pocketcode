import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { MAX_SOURCE_BYTES, MAX_STDIN_BYTES, RUN_POLL_MS } from '@pocketcode/shared';
import {
  createRunBody,
  createRunResponse,
  errorResponseSchema,
  idParams,
  languagesResponse,
  runSchema,
  type Run,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { executions, languages } from '../../db/schema';
import { newId, sha256 } from '../../platform/crypto';
import { errors } from '../../platform/errors';
import { enabledLanguages, limitsFor } from './languages';
import { acquireRunLock, releaseRunLock, ownerKey, takeRunQuota, type RunOwner } from './quota';

const deviceHeader = z.uuid();

/** A signed-in user, or a guest identified by device id (+ IP for the hourly cap). */
function runOwner(request: FastifyRequest, salt: string): RunOwner {
  if (request.user) return { kind: 'user', userId: request.user.id };
  const device = deviceHeader.safeParse(request.headers['x-device-id']);
  if (!device.success) throw errors.unauthenticated();
  return {
    kind: 'guest',
    guestKey: sha256(`${salt}:device:${device.data}`).slice(0, 32),
    ipHash: request.ipHash,
  };
}

/** Backoff for clients polling a run (Blueprint §9): 500 ms → 1 s → 2 s. */
export function pollAfter(createdAt: Date, now = Date.now()): number {
  const age = now - createdAt.getTime();
  return age < 2_000 ? RUN_POLL_MS[0] : age < 6_000 ? RUN_POLL_MS[1] : RUN_POLL_MS[2];
}

type ExecutionRow = typeof executions.$inferSelect;
export const toRun = (e: ExecutionRow): Run => ({
  id: e.id,
  languageId: e.languageId as Run['languageId'],
  status: e.status,
  outcome: e.outcome,
  stdout: e.stdout,
  stderr: e.stderr,
  compileOutput: e.compileOutput,
  exitCode: e.exitCode,
  timeMs: e.timeMs,
  memoryKb: e.memoryKb,
  truncated: e.truncated,
  createdAt: e.createdAt.toISOString(),
  pollAfterMs: e.status === 'completed' ? null : pollAfter(e.createdAt),
});

export async function executionRoutes(app: FastifyInstance, { db, redis, config, runQueue }: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/languages',
    { schema: { tags: ['execution'], response: { 200: languagesResponse } } },
    async () => ({
      languages: (await enabledLanguages(db)).map((l) => {
        const limits = limitsFor(l.timeMultiplier);
        return {
          id: l.id as z.infer<typeof languagesResponse>['languages'][number]['id'],
          displayName: l.displayName,
          fileExt: l.fileExt,
          limits: { cpuMs: limits.cpuMs, wallMs: limits.wallMs, memoryKb: limits.memoryKb },
        };
      }),
    }),
  );

  r.post(
    '/runs',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags: ['execution'],
        body: createRunBody,
        response: {
          202: createRunResponse,
          400: errorResponseSchema,
          401: errorResponseSchema,
          413: errorResponseSchema,
          429: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const owner = runOwner(request, config.IP_HASH_SALT);
      const { languageId, files, entry, stdin } = request.body;
      const file = files[0]!;
      if (file.name !== entry) throw errors.validation('entry must name one of the files');
      if (Buffer.byteLength(file.content) > MAX_SOURCE_BYTES)
        throw errors.tooLarge('Source is limited to 64 KB', 'source');
      if (Buffer.byteLength(stdin) > MAX_STDIN_BYTES)
        throw errors.tooLarge('Input is limited to 1 MB', 'stdin');
      const [language] = await db
        .select()
        .from(languages)
        .where(and(eq(languages.id, languageId), eq(languages.enabled, true)))
        .limit(1);
      if (!language) throw errors.validation('This language is not available');

      const id = newId();
      await acquireRunLock(redis, owner, id);
      try {
        await takeRunQuota(redis, owner);
        await db.insert(executions).values({
          id,
          userId: owner.kind === 'user' ? owner.userId : null,
          guestKey: owner.kind === 'guest' ? owner.guestKey : null,
          languageId,
          sourceHash: sha256(file.content),
          stdin,
        });
        // Source travels only in the job (Redis), never stored with the run (Blueprint §8).
        await runQueue.add(
          'run',
          {
            executionId: id,
            languageId,
            fileName: file.name,
            source: file.content,
            stdin,
            limits: limitsFor(language.timeMultiplier),
          },
          { jobId: id },
        );
      } catch (err) {
        await releaseRunLock(redis, ownerKey(owner), id);
        throw err;
      }
      return reply.status(202).send({ id, status: 'queued', pollAfterMs: RUN_POLL_MS[0] });
    },
  );

  r.get(
    '/runs/:id',
    {
      schema: {
        tags: ['execution'],
        params: idParams,
        response: { 200: runSchema, 401: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request) => {
      const owner = runOwner(request, config.IP_HASH_SALT);
      const [row] = await db
        .select()
        .from(executions)
        .where(
          and(
            eq(executions.id, request.params.id),
            owner.kind === 'user'
              ? eq(executions.userId, owner.userId)
              : eq(executions.guestKey, owner.guestKey),
          ),
        )
        .limit(1);
      if (!row) throw errors.notFound();
      return toRun(row);
    },
  );
}
