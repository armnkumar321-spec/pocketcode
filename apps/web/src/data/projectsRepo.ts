import { v7 as uuidv7 } from 'uuid';
import {
  defaultFileName,
  getLanguage,
  validateProjectName,
  type LanguageId,
} from '@pocketcode/shared';
import { db as defaultDb, type FileRecord, type PocketDB, type ProjectRecord } from './db';
import { byteLength } from './filesRepo';
import { readAccountId } from './metaRepo';
import { fail, ok, type Result } from './results';

export function createProjectsRepo(db: PocketDB = defaultDb) {
  return {
    /** Live projects, most recently changed first. */
    async list(): Promise<ProjectRecord[]> {
      const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
      return rows.filter((p) => p.deletedAt === null);
    },

    async get(id: string): Promise<ProjectRecord | undefined> {
      const p = await db.projects.get(id);
      return p && p.deletedAt === null ? p : undefined;
    },

    /** Creates a project with a starter file for its language, opened as the first tab. */
    async create(input: {
      name: string;
      languageId: LanguageId;
    }): Promise<Result<{ project: ProjectRecord; file: FileRecord }>> {
      const error = validateProjectName(input.name);
      if (error) return fail(error);
      const now = Date.now();
      // Made while signed in: syncs with that account. Signed out: stays on this device.
      const ownerId = await readAccountId(db);
      const project: ProjectRecord = {
        id: uuidv7(),
        name: input.name.trim(),
        description: '',
        defaultLanguage: input.languageId,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        localVersion: 1,
        serverVersion: null,
        dirty: 1,
        ownerId,
      };
      const template = getLanguage(input.languageId).template;
      const file: FileRecord = {
        id: uuidv7(),
        projectId: project.id,
        parentId: null,
        name: defaultFileName(input.languageId),
        kind: 'file',
        languageId: input.languageId,
        content: template,
        contentSize: byteLength(template),
        cursor: 0,
        scrollTop: 0,
        localVersion: 1,
        serverVersion: null,
        dirty: 1,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.transaction('rw', db.projects, db.files, db.tabs, async () => {
        await db.projects.add(project);
        await db.files.add(file);
        await db.tabs.add({ fileId: file.id, projectId: project.id, order: 0, lastActiveAt: now });
      });
      return ok({ project, file });
    },

    async rename(id: string, name: string): Promise<Result<ProjectRecord>> {
      const error = validateProjectName(name);
      if (error) return fail(error);
      return db.transaction('rw', db.projects, async () => {
        const p = await db.projects.get(id);
        if (!p || p.deletedAt !== null) return fail('missing');
        const patch = {
          name: name.trim(),
          updatedAt: Date.now(),
          localVersion: p.localVersion + 1,
          dirty: 1 as const,
        };
        await db.projects.update(id, patch);
        return ok({ ...p, ...patch });
      });
    },

    /** Soft delete (tombstone). Files stay untouched so `restore` brings everything back. */
    async remove(id: string): Promise<Result> {
      const n = await db.projects
        .where('id')
        .equals(id)
        .modify((p) => {
          if (p.deletedAt === null) {
            p.deletedAt = Date.now();
            p.localVersion += 1;
            p.dirty = 1;
          }
        });
      return n ? ok(undefined) : fail('missing');
    },

    async restore(id: string): Promise<void> {
      await db.projects
        .where('id')
        .equals(id)
        .modify((p) => {
          p.deletedAt = null;
          p.localVersion += 1;
          p.dirty = 1;
        });
    },

    /**
     * Drops project tombstones older than `before`, with their files and tabs. A deletion the
     * server has not heard about yet is kept until it is pushed.
     */
    async purgeDeleted(before: number): Promise<number> {
      return db.transaction('rw', db.projects, db.files, db.tabs, async () => {
        const old = await db.projects
          .filter(
            (p) =>
              p.deletedAt !== null &&
              p.deletedAt < before &&
              (p.dirty === 0 || p.serverVersion === null),
          )
          .toArray();
        for (const p of old) {
          await db.files.where('projectId').equals(p.id).delete();
          await db.tabs.where('projectId').equals(p.id).delete();
        }
        await db.projects.bulkDelete(old.map((p) => p.id));
        return old.length;
      });
    },
  };
}

export type ProjectsRepo = ReturnType<typeof createProjectsRepo>;
export const projectsRepo = createProjectsRepo();
