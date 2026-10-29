import { and, asc, eq, gt, lt, sql } from 'drizzle-orm';
import {
  MAX_EDITABLE_FILE_BYTES,
  SYNC,
  validateFileName,
  languageFromFileName,
} from '@pocketcode/shared';
import type {
  PullResponse,
  PushFileItem,
  PushFileResult,
  PushProjectItem,
  PushProjectResult,
  SyncFile,
  SyncProject,
} from '@pocketcode/shared/api';
import type { Db, Tx } from '../../db/client';
import { files, projects } from '../../db/schema';
import { sha256 } from '../../platform/crypto';
import { isUniqueViolation } from '../../platform/errors';

type ProjectRow = typeof projects.$inferSelect;
type FileRow = typeof files.$inferSelect;

/** Same key as the `sync_bump_seq` trigger (migration 0003). */
const userLock = (userId: string) => sql`7357, hashtext(${userId}::text)`;

export const toSyncProject = (p: ProjectRow): SyncProject => ({
  id: p.id,
  name: p.name,
  description: p.description,
  defaultLanguage: p.defaultLanguage as SyncProject['defaultLanguage'],
  version: p.version,
  deleted: p.deletedAt !== null,
  updatedAt: p.updatedAt.toISOString(),
});

export const toSyncFile = (f: FileRow): SyncFile => ({
  id: f.id,
  projectId: f.projectId,
  parentId: f.parentId,
  name: f.name,
  kind: f.kind,
  content: f.content,
  contentHash: f.contentHash,
  version: f.version,
  deleted: f.deletedAt !== null,
  updatedAt: f.updatedAt.toISOString(),
});

/**
 * Everything of the user's that changed after `since`, oldest first, tombstones included.
 * Projects and files share one sequence, so one cursor covers both tables.
 */
export async function pull(db: Db, userId: string, since: number): Promise<PullResponse> {
  return db.transaction(async (tx) => {
    // Waits for this user's in-flight writes, so no lower seq can commit after we answer.
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${userLock(userId)})`);
    const limit = SYNC.pullPageSize;
    const [ps, fs] = await Promise.all([
      tx
        .select()
        .from(projects)
        .where(and(eq(projects.userId, userId), gt(projects.seq, since)))
        .orderBy(asc(projects.seq))
        .limit(limit + 1),
      tx
        .select()
        .from(files)
        .where(and(eq(files.userId, userId), gt(files.seq, since)))
        .orderBy(asc(files.seq))
        .limit(limit + 1),
    ]);
    const merged = [
      ...ps.map((row) => ({ seq: row.seq, project: row })),
      ...fs.map((row) => ({ seq: row.seq, file: row })),
    ].sort((a, b) => a.seq - b.seq);
    const page = merged.slice(0, limit);
    return {
      projects: page.flatMap((r) => ('project' in r ? [toSyncProject(r.project)] : [])),
      files: page.flatMap((r) => ('file' in r ? [toSyncFile(r.file)] : [])),
      cursor: page.at(-1)?.seq ?? since,
      hasMore: merged.length > limit,
    };
  });
}

/**
 * Project metadata is last-writer-wins: a name is cheap to redo, and the files hold the work.
 * The one exception is a delete based on a stale version: the project changed elsewhere, so it is
 * refused and the client adopts the server copy. Nothing is discarded silently.
 */
async function pushProject(
  tx: Tx,
  userId: string,
  item: PushProjectItem,
): Promise<PushProjectResult> {
  const [existing] = await tx.select().from(projects).where(eq(projects.id, item.id)).limit(1);
  if (existing && existing.userId !== userId)
    return { id: item.id, status: 'rejected', reason: 'forbidden' };
  const fields = {
    name: item.name,
    description: item.description,
    defaultLanguage: item.defaultLanguage,
    deletedAt: item.deleted ? new Date() : null,
  };
  if (!existing) {
    const [row] = await tx
      .insert(projects)
      .values({ id: item.id, userId, ...fields })
      .returning();
    return { id: item.id, status: 'ok', version: row!.version };
  }
  const stale = item.baseVersion !== existing.version;
  if (stale && item.deleted && existing.deletedAt === null) {
    return { id: item.id, status: 'conflict', server: toSyncProject(existing) };
  }
  const unchanged =
    existing.name === fields.name &&
    existing.description === fields.description &&
    existing.defaultLanguage === fields.defaultLanguage &&
    (existing.deletedAt !== null) === item.deleted;
  if (unchanged) return { id: item.id, status: 'ok', version: existing.version };
  const [row] = await tx
    .update(projects)
    .set({
      ...fields,
      // Keep the original deletion time when re-sending a tombstone.
      deletedAt: item.deleted ? (existing.deletedAt ?? fields.deletedAt) : null,
      version: sql`${projects.version} + 1`,
    })
    .where(eq(projects.id, item.id))
    .returning();
  return { id: item.id, status: 'ok', version: row!.version };
}

/** Live writes into a deleted project or folder bring it back: work is never hidden by a delete. */
async function reviveParents(tx: Tx, userId: string, projectId: string, parentId: string | null) {
  await tx
    .update(projects)
    .set({ deletedAt: null, version: sql`${projects.version} + 1` })
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.userId, userId),
        sql`${projects.deletedAt} is not null`,
      ),
    );
  for (let id = parentId; id;) {
    const [folder] = await tx
      .update(files)
      .set({ deletedAt: null, version: sql`${files.version} + 1` })
      .where(and(eq(files.id, id), eq(files.userId, userId), sql`${files.deletedAt} is not null`))
      .returning({ parentId: files.parentId });
    if (!folder) break;
    id = folder.parentId;
  }
}

/**
 * Blueprint §14: accepted when `baseVersion` matches; identical content (by hash) is accepted
 * whatever the version (retries, the same edit on two devices); otherwise a conflict carrying the
 * server copy, and the client decides.
 */
async function pushFile(tx: Tx, userId: string, item: PushFileItem): Promise<PushFileResult> {
  const reject = (reason: Extract<PushFileResult, { status: 'rejected' }>['reason']) =>
    ({ id: item.id, status: 'rejected', reason }) as const;
  const [existing] = await tx.select().from(files).where(eq(files.id, item.id)).limit(1);
  if (existing && (existing.userId !== userId || existing.projectId !== item.projectId))
    return reject('forbidden');
  if (validateFileName(item.name)) return reject('invalid_name');
  const content = item.kind === 'folder' ? '' : item.content;
  const size = Buffer.byteLength(content, 'utf8');
  if (size > MAX_EDITABLE_FILE_BYTES) return reject('too_large');

  const [project] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, item.projectId), eq(projects.userId, userId)))
    .limit(1);
  if (!project) return reject('missing_project');
  if (item.parentId) {
    const [parent] = await tx
      .select({ projectId: files.projectId, kind: files.kind })
      .from(files)
      .where(and(eq(files.id, item.parentId), eq(files.userId, userId)))
      .limit(1);
    if (!parent || parent.projectId !== item.projectId || parent.kind !== 'folder')
      return reject('missing_parent');
  }

  const hash = sha256(content);
  if (existing) {
    const same =
      existing.contentHash === hash &&
      existing.name === item.name &&
      existing.parentId === item.parentId &&
      (existing.deletedAt !== null) === item.deleted;
    if (same) return { id: item.id, status: 'ok', version: existing.version };
    if (item.baseVersion !== existing.version)
      return { id: item.id, status: 'conflict', server: toSyncFile(existing) };
  }
  if (!item.deleted) await reviveParents(tx, userId, item.projectId, item.parentId);

  const fields = {
    parentId: item.parentId,
    name: item.name,
    languageId: item.kind === 'file' ? (languageFromFileName(item.name)?.id ?? null) : null,
    content,
    contentSizeBytes: size,
    contentHash: hash,
  };
  try {
    // A savepoint, so a name clash undoes only this item.
    const row = await tx.transaction(async (sp) => {
      if (!existing) {
        const [created] = await sp
          .insert(files)
          .values({
            id: item.id,
            projectId: item.projectId,
            userId,
            kind: item.kind,
            deletedAt: item.deleted ? new Date() : null,
            ...fields,
          })
          .returning();
        return created!;
      }
      const [updated] = await sp
        .update(files)
        .set({
          ...fields,
          deletedAt: item.deleted ? (existing.deletedAt ?? new Date()) : null,
          version: sql`${files.version} + 1`,
        })
        .where(eq(files.id, item.id))
        .returning();
      return updated!;
    });
    return { id: item.id, status: 'ok', version: row.version };
  } catch (err) {
    if (isUniqueViolation(err)) return { id: item.id, status: 'name_taken' };
    throw err;
  }
}

/** Projects first (files need them), then files in the order sent (parents before children). */
export async function push(
  db: Db,
  userId: string,
  body: { projects: PushProjectItem[]; files: PushFileItem[] },
) {
  return db.transaction(async (tx) => {
    const projectResults: PushProjectResult[] = [];
    for (const item of body.projects) projectResults.push(await pushProject(tx, userId, item));
    const fileResults: PushFileResult[] = [];
    for (const item of body.files) fileResults.push(await pushFile(tx, userId, item));
    return { projects: projectResults, files: fileResults };
  });
}

/**
 * Drops tombstones older than `before` (Blueprint §14: 30 days). A deleted project takes its files
 * with it; a deleted folder stays while a live file still points at it.
 */
export async function purgeTombstones(
  db: Db,
  before: Date,
): Promise<{ projects: number; files: number }> {
  const p = await db
    .delete(projects)
    .where(lt(projects.deletedAt, before))
    .returning({ id: projects.id });
  const f = await db
    .delete(files)
    .where(
      and(
        lt(files.deletedAt, before),
        sql`not exists (select 1 from ${files} as c where c.parent_id = ${files.id} and c.deleted_at is null)`,
      ),
    )
    .returning({ id: files.id });
  return { projects: p.length, files: f.length };
}
