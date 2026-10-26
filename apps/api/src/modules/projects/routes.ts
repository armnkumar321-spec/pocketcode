import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  MAX_EDITABLE_FILE_BYTES,
  languageFromFileName,
  validateFileName,
} from '@pocketcode/shared';
import {
  createFileBody,
  createProjectBody,
  errorResponseSchema,
  fileMetaSchema,
  fileSchema,
  idParams,
  patchFileBody,
  patchProjectBody,
  projectSchema,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { files, projects } from '../../db/schema';
import { newId, sha256 } from '../../platform/crypto';
import { AppError, errors } from '../../platform/errors';
import { requireUser } from '../../platform/session';
import { createProjectsRepo } from './repo';

type ProjectRow = typeof projects.$inferSelect;
type FileRow = typeof files.$inferSelect;

const toProject = (p: ProjectRow) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  defaultLanguage: p.defaultLanguage as z.infer<typeof projectSchema>['defaultLanguage'],
  version: p.version,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

const toFileMeta = (f: Omit<FileRow, 'content' | 'userId' | 'deletedAt' | 'createdAt'>) => ({
  id: f.id,
  projectId: f.projectId,
  parentId: f.parentId,
  name: f.name,
  kind: f.kind,
  languageId: (f.languageId ?? null) as z.infer<typeof fileMetaSchema>['languageId'],
  contentSizeBytes: f.contentSizeBytes,
  contentHash: f.contentHash,
  version: f.version,
  updatedAt: f.updatedAt.toISOString(),
});

const byteLength = (s: string) => Buffer.byteLength(s, 'utf8');

function checkName(name: string) {
  const error = validateFileName(name);
  if (error) throw errors.validation('Invalid name', [{ path: '/name', message: error }]);
}

/**
 * Postgres unique_violation (23505) → 409 instead of 500. Drizzle wraps driver errors in a
 * DrizzleQueryError, so the code is looked up along the `cause` chain.
 */
function isUniqueViolation(err: unknown): boolean {
  for (let e = err; typeof e === 'object' && e !== null; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

export async function projectRoutes(app: FastifyInstance, { db }: Deps) {
  const repo = createProjectsRepo(db);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const common = { 401: errorResponseSchema, 404: errorResponseSchema };

  r.get(
    '/projects',
    {
      schema: {
        tags: ['projects'],
        response: { 200: z.object({ projects: z.array(projectSchema) }), ...common },
      },
    },
    async (request) => ({
      projects: (await repo.listProjects(requireUser(request).id)).map(toProject),
    }),
  );

  r.post(
    '/projects',
    {
      schema: {
        tags: ['projects'],
        body: createProjectBody,
        response: {
          201: projectSchema,
          400: errorResponseSchema,
          409: errorResponseSchema,
          ...common,
        },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      try {
        const [row] = await db
          .insert(projects)
          .values({
            id: request.body.id ?? newId(),
            userId: user.id,
            name: request.body.name,
            description: request.body.description,
            defaultLanguage: request.body.defaultLanguage,
          })
          .returning();
        return reply.status(201).send(toProject(row!));
      } catch (err) {
        // A client-chosen id that already exists (anyone's) is a conflict, never an overwrite.
        if (isUniqueViolation(err)) throw errors.conflict('A project with this id already exists');
        throw err;
      }
    },
  );

  r.get(
    '/projects/:id',
    {
      schema: { tags: ['projects'], params: idParams, response: { 200: projectSchema, ...common } },
    },
    async (request) => {
      const p = await repo.getProject(requireUser(request).id, request.params.id);
      if (!p) throw errors.notFound();
      return toProject(p);
    },
  );

  r.patch(
    '/projects/:id',
    {
      schema: {
        tags: ['projects'],
        params: idParams,
        body: patchProjectBody,
        response: { 200: projectSchema, 400: errorResponseSchema, ...common },
      },
    },
    async (request) => {
      const user = requireUser(request);
      const [row] = await db
        .update(projects)
        .set({ ...request.body, version: sql`${projects.version} + 1` })
        .where(
          and(
            eq(projects.id, request.params.id),
            eq(projects.userId, user.id),
            sql`${projects.deletedAt} is null`,
          ),
        )
        .returning();
      if (!row) throw errors.notFound();
      return toProject(row);
    },
  );

  r.delete(
    '/projects/:id',
    { schema: { tags: ['projects'], params: idParams, response: { 204: z.null(), ...common } } },
    async (request, reply) => {
      const user = requireUser(request);
      const [row] = await db
        .update(projects)
        .set({ deletedAt: new Date(), version: sql`${projects.version} + 1` })
        .where(
          and(
            eq(projects.id, request.params.id),
            eq(projects.userId, user.id),
            sql`${projects.deletedAt} is null`,
          ),
        )
        .returning({ id: projects.id });
      if (!row) throw errors.notFound();
      return reply.status(204).send(null);
    },
  );

  r.get(
    '/projects/:id/files',
    {
      schema: {
        tags: ['files'],
        params: idParams,
        response: { 200: z.object({ files: z.array(fileMetaSchema) }), ...common },
      },
    },
    async (request) => {
      const user = requireUser(request);
      if (!(await repo.getProject(user.id, request.params.id))) throw errors.notFound();
      return { files: (await repo.listFiles(user.id, request.params.id)).map(toFileMeta) };
    },
  );

  r.post(
    '/projects/:id/files',
    {
      schema: {
        tags: ['files'],
        params: idParams,
        body: createFileBody,
        response: {
          201: fileSchema,
          400: errorResponseSchema,
          409: errorResponseSchema,
          413: errorResponseSchema,
          ...common,
        },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const { body } = request;
      if (!(await repo.getProject(user.id, request.params.id))) throw errors.notFound();
      checkName(body.name);
      if (byteLength(body.content) > MAX_EDITABLE_FILE_BYTES)
        throw errors.tooLarge('Files are limited to 256 KB');
      if (body.kind === 'folder' && body.content)
        throw errors.validation('Folders have no content');
      if (body.parentId) {
        const parent = await repo.getFile(user.id, body.parentId);
        if (!parent || parent.projectId !== request.params.id) throw errors.notFound();
        if (parent.kind !== 'folder') throw errors.validation('Parent must be a folder');
      }
      try {
        const [row] = await db
          .insert(files)
          .values({
            id: body.id ?? newId(),
            projectId: request.params.id,
            userId: user.id,
            parentId: body.parentId,
            name: body.name,
            kind: body.kind,
            languageId: body.kind === 'file' ? (languageFromFileName(body.name)?.id ?? null) : null,
            content: body.content,
            contentSizeBytes: byteLength(body.content),
            contentHash: sha256(body.content),
          })
          .returning();
        await db
          .update(projects)
          .set({ updatedAt: new Date() })
          .where(eq(projects.id, request.params.id));
        return reply.status(201).send({ ...toFileMeta(row!), content: row!.content });
      } catch (err) {
        if (isUniqueViolation(err)) throw errors.conflict('Something here already has that name');
        throw err;
      }
    },
  );

  r.get(
    '/files/:id',
    { schema: { tags: ['files'], params: idParams, response: { 200: fileSchema, ...common } } },
    async (request) => {
      const f = await repo.getFile(requireUser(request).id, request.params.id);
      if (!f) throw errors.notFound();
      return { ...toFileMeta(f), content: f.content };
    },
  );

  r.patch(
    '/files/:id',
    {
      schema: {
        tags: ['files'],
        params: idParams,
        body: patchFileBody,
        response: {
          200: fileSchema,
          400: errorResponseSchema,
          409: errorResponseSchema,
          413: errorResponseSchema,
          ...common,
        },
      },
    },
    async (request) => {
      const user = requireUser(request);
      const { baseVersion, content, name } = request.body;
      if (name !== undefined) checkName(name);
      if (content !== undefined && byteLength(content) > MAX_EDITABLE_FILE_BYTES) {
        throw errors.tooLarge('Files are limited to 256 KB');
      }
      const current = await repo.getFile(user.id, request.params.id);
      if (!current) throw errors.notFound();
      if (current.kind === 'folder' && content !== undefined)
        throw errors.validation('Folders have no content');
      const patch: Partial<FileRow> = {};
      if (content !== undefined) {
        Object.assign(patch, {
          content,
          contentSizeBytes: byteLength(content),
          contentHash: sha256(content),
        });
      }
      if (name !== undefined) {
        Object.assign(patch, {
          name,
          languageId: current.kind === 'file' ? (languageFromFileName(name)?.id ?? null) : null,
        });
      }
      try {
        // Compare-and-set on the version: a stale baseVersion never overwrites (Blueprint §9, §14).
        const [row] = await db
          .update(files)
          .set({ ...patch, version: sql`${files.version} + 1` })
          .where(
            and(
              eq(files.id, current.id),
              eq(files.userId, user.id),
              eq(files.version, baseVersion),
              sql`${files.deletedAt} is null`,
            ),
          )
          .returning();
        if (!row) {
          const latest = await repo.getFile(user.id, current.id);
          if (!latest) throw errors.notFound();
          throw new AppError(409, 'VERSION_CONFLICT', 'The file changed on the server', {
            serverVersion: latest.version,
            serverContentHash: latest.contentHash,
          });
        }
        await db
          .update(projects)
          .set({ updatedAt: new Date() })
          .where(eq(projects.id, row.projectId));
        return { ...toFileMeta(row), content: row.content };
      } catch (err) {
        if (isUniqueViolation(err)) throw errors.conflict('Something here already has that name');
        throw err;
      }
    },
  );

  r.delete(
    '/files/:id',
    { schema: { tags: ['files'], params: idParams, response: { 204: z.null(), ...common } } },
    async (request, reply) => {
      const user = requireUser(request);
      const ids = await repo.subtreeIds(user.id, request.params.id);
      if (ids.length === 0) throw errors.notFound();
      await repo.softDeleteFiles(user.id, ids);
      return reply.status(204).send(null);
    },
  );
}
