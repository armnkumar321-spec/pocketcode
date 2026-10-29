import { v7 as uuidv7 } from 'uuid';
import {
  MAX_EDITABLE_FILE_BYTES,
  languageFromFileName,
  validateFileName,
} from '@pocketcode/shared';
import { db as defaultDb, type FileKind, type FileRecord, type PocketDB } from './db';
import { DRAFT_PREFIX } from './draftsRepo';
import type { Journal } from './journal';
import { fail, ok, type Result } from './results';
import { descendantIds, uniqueName } from './tree';

const encoder = new TextEncoder();

export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

export interface RecentFile {
  file: FileRecord;
  projectName: string;
}

export function createFilesRepo(db: PocketDB = defaultDb) {
  // Projects hold tens of files, so filtering one project's rows beats a compound index
  // (IndexedDB cannot index the null parentId of root entries anyway).
  const liveSiblings = async (projectId: string, parentId: string | null) =>
    (await db.files.where('projectId').equals(projectId).toArray()).filter(
      (f) => f.deletedAt === null && f.parentId === parentId,
    );

  const checkName = async (
    projectId: string,
    parentId: string | null,
    name: string,
    exceptId?: string,
  ): Promise<Result<string>> => {
    const error = validateFileName(name);
    if (error) return fail(error);
    const trimmed = name.trim();
    const siblings = await liveSiblings(projectId, parentId);
    if (siblings.some((f) => f.id !== exceptId && f.name.toLowerCase() === trimmed.toLowerCase())) {
      return fail('name_taken');
    }
    return ok(trimmed);
  };

  const create = async (
    kind: FileKind,
    projectId: string,
    parentId: string | null,
    name: string,
    content = '',
  ): Promise<Result<FileRecord>> =>
    db.transaction('rw', db.files, db.projects, async () => {
      if (parentId !== null) {
        const parent = await db.files.get(parentId);
        if (!parent || parent.deletedAt !== null) return fail('missing');
        if (parent.kind !== 'folder') return fail('not_a_folder');
      }
      if (byteLength(content) > MAX_EDITABLE_FILE_BYTES) return fail('too_large');
      const checked = await checkName(projectId, parentId, name);
      if (!checked.ok) return checked;
      const now = Date.now();
      const file: FileRecord = {
        id: uuidv7(),
        projectId,
        parentId,
        name: checked.value,
        kind,
        languageId: kind === 'file' ? (languageFromFileName(checked.value)?.id ?? null) : null,
        content,
        contentSize: byteLength(content),
        cursor: 0,
        scrollTop: 0,
        localVersion: 1,
        serverVersion: null,
        dirty: 1,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.files.add(file);
      await db.projects.update(projectId, { updatedAt: now });
      return ok(file);
    });

  return {
    async get(id: string): Promise<FileRecord | undefined> {
      const f = await db.files.get(id);
      return f && f.deletedAt === null ? f : undefined;
    },

    /** All live files and folders of a project, flat (see tree.ts for the hierarchy). */
    async listByProject(projectId: string): Promise<FileRecord[]> {
      const rows = await db.files.where('projectId').equals(projectId).toArray();
      return rows.filter((f) => f.deletedAt === null);
    },

    createFile: (projectId: string, parentId: string | null, name: string, content = '') =>
      create('file', projectId, parentId, name, content),

    createFolder: (projectId: string, parentId: string | null, name: string) =>
      create('folder', projectId, parentId, name),

    async rename(id: string, name: string): Promise<Result<FileRecord>> {
      return db.transaction('rw', db.files, async () => {
        const file = await db.files.get(id);
        if (!file || file.deletedAt !== null) return fail('missing');
        const checked = await checkName(file.projectId, file.parentId, name, id);
        if (!checked.ok) return checked;
        const patch: Partial<FileRecord> = {
          name: checked.value,
          languageId:
            file.kind === 'file' ? (languageFromFileName(checked.value)?.id ?? null) : null,
          localVersion: file.localVersion + 1,
          dirty: 1,
          updatedAt: Date.now(),
        };
        await db.files.update(id, patch);
        return ok({ ...file, ...patch });
      });
    },

    /** Soft-deletes a file, or a folder and everything in it. Returns the ids for `restore`. */
    async remove(id: string): Promise<Result<string[]>> {
      return db.transaction('rw', db.files, db.tabs, async () => {
        const file = await db.files.get(id);
        if (!file || file.deletedAt !== null) return fail('missing');
        const all = (await db.files.where('projectId').equals(file.projectId).toArray()).filter(
          (f) => f.deletedAt === null,
        );
        const ids = descendantIds(all, id);
        const now = Date.now();
        await db.files
          .where('id')
          .anyOf(ids)
          .modify((f) => {
            f.deletedAt = now;
            f.localVersion += 1;
            f.dirty = 1;
          });
        await db.tabs.bulkDelete(ids);
        return ok(ids);
      });
    },

    /** Undo for `remove`. A name taken in the meantime gets a " (1)" suffix instead of failing. */
    async restore(ids: string[]): Promise<void> {
      await db.transaction('rw', db.files, async () => {
        const rows = (await db.files.bulkGet(ids)).filter((f): f is FileRecord => !!f);
        const restoring = new Set(ids);
        for (const f of rows) {
          // Only the top of the deleted subtree can collide; its children keep their old parent.
          if (f.parentId !== null && restoring.has(f.parentId)) continue;
          const siblings = (await liveSiblings(f.projectId, f.parentId)).map((s) => s.name);
          const name = uniqueName(f.name, new Set(siblings));
          await db.files.update(f.id, {
            name,
            deletedAt: null,
            dirty: 1,
            localVersion: f.localVersion + 1,
          });
        }
        await db.files
          .where('id')
          .anyOf(ids)
          .modify((f) => {
            if (f.deletedAt !== null) {
              f.deletedAt = null;
              f.dirty = 1;
              f.localVersion += 1;
            }
          });
      });
    },

    async saveContent(
      id: string,
      content: string,
      cursor: number,
      updatedAt = Date.now(),
      baseRev?: number,
    ): Promise<Result> {
      const size = byteLength(content);
      if (size > MAX_EDITABLE_FILE_BYTES) return fail('too_large');
      return db.transaction('rw', db.files, db.projects, db.conflicts, async () => {
        const file = await db.files.get(id);
        if (!file || file.deletedAt !== null) return fail('missing');
        // The text was edited from an older server copy than the one a pull just stored: keep
        // both by recording the stored copy as "theirs" (Blueprint §14: never overwrite silently).
        if (
          baseRev !== undefined &&
          baseRev !== (file.remoteRev ?? 0) &&
          !(await db.conflicts.get(id))
        ) {
          await db.conflicts.put({
            fileId: id,
            projectId: file.projectId,
            theirs: {
              name: file.name,
              parentId: file.parentId,
              content: file.content,
              deleted: false,
              version: file.serverVersion ?? 0,
              updatedAt: file.updatedAt,
            },
            detectedAt: Date.now(),
          });
        }
        await db.files.update(id, {
          content,
          contentSize: size,
          cursor,
          updatedAt,
          dirty: 1,
          localVersion: file.localVersion + 1,
        });
        await db.projects.update(file.projectId, { updatedAt });
        return ok(undefined);
      });
    },

    /** Cursor and scroll only: not a content change, so no version bump or dirty flag. */
    async saveViewState(id: string, cursor: number, scrollTop: number): Promise<void> {
      await db.files.update(id, { cursor, scrollTop });
    },

    /** Most recently edited files across live projects. */
    async recent(limit = 5): Promise<RecentFile[]> {
      const out: RecentFile[] = [];
      const projects = new Map((await db.projects.toArray()).map((p) => [p.id, p]));
      await db.files
        .orderBy('updatedAt')
        .reverse()
        .until(() => out.length >= limit)
        .each((file) => {
          const project = projects.get(file.projectId);
          if (
            file.kind === 'file' &&
            file.deletedAt === null &&
            project &&
            project.deletedAt === null
          ) {
            out.push({ file, projectName: project.name });
          }
        });
      return out;
    },

    /** Drops tombstones older than `before` (Blueprint §14: purge after 30 days), once synced. */
    async purgeDeleted(before: number): Promise<number> {
      return db.files
        .filter(
          (f) =>
            f.deletedAt !== null &&
            f.deletedAt < before &&
            (f.dirty === 0 || f.serverVersion === null),
        )
        .delete();
    },

    /**
     * Applies crash-journal entries that are newer than the stored file, then drops them.
     * Entries that cannot be applied (file over the cap) are kept so no text is thrown away.
     */
    async recoverFromJournal(journal: Journal): Promise<number> {
      let recovered = 0;
      for (const entry of journal.entries()) {
        // Problem drafts are journalled too; draftsRepo recovers those.
        if (entry.fileId.startsWith(DRAFT_PREFIX)) continue;
        const file = await db.files.get(entry.fileId);
        if (!file || file.deletedAt !== null || entry.at <= file.updatedAt) {
          journal.remove(entry.fileId);
          continue;
        }
        const res = await this.saveContent(entry.fileId, entry.content, entry.cursor, entry.at);
        if (res.ok) {
          journal.remove(entry.fileId);
          recovered++;
        }
      }
      return recovered;
    },
  };
}

export type FilesRepo = ReturnType<typeof createFilesRepo>;
export const filesRepo = createFilesRepo();
