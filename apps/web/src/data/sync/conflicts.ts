import { v7 as uuidv7 } from 'uuid';
import { languageFromFileName } from '@pocketcode/shared';
import { db as defaultDb, type FileRecord, type PocketDB } from '../db';
import { byteLength } from '../filesRepo';
import { uniqueName } from '../tree';

/** "main.cpp" → "main (conflict).cpp", then " (1)" etc. if that is taken too. */
export function conflictName(name: string, taken: ReadonlySet<string>): string {
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  return uniqueName(`${base} (conflict)${ext}`, taken);
}

/**
 * The three answers of the conflict sheet (Blueprint §14). Each returns the ids whose stored text
 * changed, for the editor to reload (lib/syncHooks).
 */
export function createConflictsRepo(db: PocketDB = defaultDb) {
  const tables = [db.files, db.conflicts, db.tabs] as const;

  /** Mine wins: the next push is based on their version, so the server accepts it. */
  async function keepMine(fileId: string): Promise<string[]> {
    return db.transaction('rw', tables, async () => {
      const c = await db.conflicts.get(fileId);
      const f = await db.files.get(fileId);
      await db.conflicts.delete(fileId);
      if (!c || !f) return [];
      await db.files.update(fileId, {
        serverVersion: c.theirs.version,
        dirty: 1,
        localVersion: f.localVersion + 1,
      });
      return [fileId];
    });
  }

  /** Theirs wins: the stored file becomes the server copy (a deletion included). */
  async function keepTheirs(fileId: string): Promise<string[]> {
    return db.transaction('rw', tables, async () => {
      const c = await db.conflicts.get(fileId);
      const f = await db.files.get(fileId);
      await db.conflicts.delete(fileId);
      if (!c || !f) return [];
      const t = c.theirs;
      await db.files.update(fileId, {
        name: t.name,
        parentId: t.parentId,
        languageId: f.kind === 'file' ? (languageFromFileName(t.name)?.id ?? null) : null,
        content: t.content,
        contentSize: byteLength(t.content),
        cursor: Math.min(f.cursor, t.content.length),
        deletedAt: t.deleted ? (f.deletedAt ?? Date.now()) : null,
        serverVersion: t.version,
        dirty: 0,
        localVersion: f.localVersion + 1,
        remoteRev: (f.remoteRev ?? 0) + 1,
        updatedAt: Date.now(),
      });
      if (t.deleted) await db.tabs.delete(fileId);
      return [fileId];
    });
  }

  /** Both: mine moves to "name (conflict).ext" as a new file, the original takes theirs. */
  async function keepBoth(fileId: string): Promise<string[]> {
    const c = await db.conflicts.get(fileId);
    const f = await db.files.get(fileId);
    if (!c || !f) return keepTheirs(fileId);
    if (c.theirs.deleted) return keepMine(fileId);
    if (f.deletedAt !== null) return keepTheirs(fileId);
    await db.transaction('rw', tables, async () => {
      const siblings = (await db.files.where('projectId').equals(f.projectId).toArray())
        .filter((s) => s.deletedAt === null && s.parentId === f.parentId)
        .map((s) => s.name);
      const name = conflictName(f.name, new Set([...siblings, c.theirs.name]));
      const now = Date.now();
      const copy: FileRecord = {
        ...f,
        id: uuidv7(),
        name,
        languageId: languageFromFileName(name)?.id ?? null,
        cursor: 0,
        scrollTop: 0,
        localVersion: 1,
        serverVersion: null,
        dirty: 1,
        remoteRev: 0,
        createdAt: now,
        updatedAt: now,
      };
      await db.files.add(copy);
    });
    return keepTheirs(fileId);
  }

  return {
    keepMine,
    keepTheirs,
    keepBoth,
    list: (projectId?: string) =>
      projectId
        ? db.conflicts.where('projectId').equals(projectId).toArray()
        : db.conflicts.toArray(),
  };
}

export const conflictsRepo = createConflictsRepo();
