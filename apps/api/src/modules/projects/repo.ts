import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { files, projects } from '../../db/schema';

/**
 * Every query is scoped by the session user's id (Blueprint §8/§15). A row owned by someone else
 * is indistinguishable from a missing row, so routes answer 404, never 403.
 */
export function createProjectsRepo(db: Db) {
  return {
    listProjects: (userId: string) =>
      db
        .select()
        .from(projects)
        .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)))
        .orderBy(desc(projects.updatedAt)),

    getProject: async (userId: string, id: string) =>
      (
        await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, id), eq(projects.userId, userId), isNull(projects.deletedAt)))
          .limit(1)
      )[0],

    listFiles: (userId: string, projectId: string) =>
      db
        .select({
          id: files.id,
          projectId: files.projectId,
          parentId: files.parentId,
          name: files.name,
          kind: files.kind,
          languageId: files.languageId,
          contentSizeBytes: files.contentSizeBytes,
          contentHash: files.contentHash,
          version: files.version,
          updatedAt: files.updatedAt,
        })
        .from(files)
        .where(
          and(eq(files.projectId, projectId), eq(files.userId, userId), isNull(files.deletedAt)),
        ),

    getFile: async (userId: string, id: string) =>
      (
        await db
          .select()
          .from(files)
          .where(and(eq(files.id, id), eq(files.userId, userId), isNull(files.deletedAt)))
          .limit(1)
      )[0],

    /** Ids of a live file/folder and everything under it (recursive CTE). */
    subtreeIds: async (userId: string, id: string): Promise<string[]> => {
      const rows = await db.execute<{ id: string }>(sql`
        with recursive tree as (
          select id from ${files} where id = ${id} and user_id = ${userId} and deleted_at is null
          union all
          select f.id from ${files} f join tree t on f.parent_id = t.id
          where f.user_id = ${userId} and f.deleted_at is null
        )
        select id from tree`);
      return rows.map((r) => r.id);
    },

    softDeleteFiles: (userId: string, ids: string[]) =>
      db
        .update(files)
        .set({ deletedAt: new Date(), version: sql`${files.version} + 1` })
        .where(and(eq(files.userId, userId), inArray(files.id, ids))),
  };
}
