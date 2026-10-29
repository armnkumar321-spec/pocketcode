import { languageFromFileName, SYNC } from '@pocketcode/shared';
import type {
  PullResponse,
  PushBody,
  PushFileItem,
  PushProjectItem,
  PushResponse,
  SyncFile,
  SyncProject,
} from '@pocketcode/shared/api';
import type { ConflictRecord, FileRecord, PocketDB, ProjectRecord } from '../db';
import { byteLength } from '../filesRepo';
import { uniqueName } from '../tree';

export interface SyncApi {
  syncPull(since: number): Promise<PullResponse>;
  syncPush(body: PushBody): Promise<PushResponse>;
}

export interface SyncDeps {
  db: PocketDB;
  api: SyncApi;
  /** Tells the editor which stored files changed under it (lib/syncHooks). */
  notify(fileIds: string[]): Promise<void>;
}

export interface SyncReport {
  pushed: number;
  pulled: number;
  conflicts: number;
  /** Items the server refused for good (bad name, too large, not ours). */
  rejected: number;
}

const PERMANENT = new Set(['too_large', 'invalid_name', 'forbidden']);
const time = (iso: string) => Date.parse(iso);

export const theirsOf = (f: SyncFile): ConflictRecord['theirs'] => ({
  name: f.name,
  parentId: f.parentId,
  content: f.content,
  deleted: f.deleted,
  version: f.version,
  updatedAt: time(f.updatedAt),
});

/**
 * Blueprint §14 sync, one round: push dirty rows of the account's projects, then pull everything
 * after the stored cursor. Never overwrites unsynced local work: dirty rows are skipped by pull,
 * and a stale push comes back as a conflict that the user resolves.
 */
export function createSyncEngine({ db, api, notify }: SyncDeps) {
  const cursorKey = (userId: string) => `syncCursor:${userId}`;

  async function getCursor(userId: string): Promise<number> {
    const v = (await db.meta.get(cursorKey(userId)))?.value;
    return typeof v === 'number' ? v : 0;
  }

  /** Dirty projects and files of the account, parents before children, conflicts held back. */
  async function collect(userId: string) {
    const owned = await db.projects.where('ownerId').equals(userId).toArray();
    const ownedIds = owned.map((p) => p.id);
    const held = new Set(await db.conflicts.toCollection().primaryKeys());
    const all = await db.files.where('projectId').anyOf(ownedIds).toArray();
    const byId = new Map(all.map((f) => [f.id, f]));
    const depth = (f: FileRecord) => {
      let d = 0;
      for (let p = f.parentId; p && d < 64; p = byId.get(p)?.parentId ?? null) d++;
      return d;
    };
    const files = all
      .filter((f) => f.dirty === 1 && !held.has(f.id))
      .map((f) => ({ f, d: depth(f) }))
      .sort((a, b) => a.d - b.d)
      .map((x) => x.f);
    return { projects: owned.filter((p) => p.dirty === 1), files };
  }

  const projectItem = (p: ProjectRecord): PushProjectItem => ({
    id: p.id,
    baseVersion: p.serverVersion,
    name: p.name,
    description: p.description,
    defaultLanguage: p.defaultLanguage,
    deleted: p.deletedAt !== null,
  });
  const fileItem = (f: FileRecord): PushFileItem => ({
    id: f.id,
    projectId: f.projectId,
    parentId: f.parentId,
    name: f.name,
    kind: f.kind,
    baseVersion: f.serverVersion,
    content: f.kind === 'folder' ? '' : f.content,
    deleted: f.deletedAt !== null,
  });

  /** Splits files into pushes of at most `pushMaxItems` and about `pushMaxBytes`. */
  function batches(files: FileRecord[]): FileRecord[][] {
    const out: FileRecord[][] = [];
    let cur: FileRecord[] = [];
    let bytes = 0;
    for (const f of files) {
      if (
        cur.length &&
        (cur.length >= SYNC.pushMaxItems || bytes + f.contentSize > SYNC.pushMaxBytes)
      ) {
        out.push(cur);
        cur = [];
        bytes = 0;
      }
      cur.push(f);
      bytes += f.contentSize;
    }
    if (cur.length) out.push(cur);
    return out;
  }

  async function applyPush(
    sentProjects: ProjectRecord[],
    sentFiles: FileRecord[],
    res: PushResponse,
    report: SyncReport,
  ) {
    const changed: string[] = [];
    await db.transaction('rw', db.projects, db.files, db.conflicts, async () => {
      const snapP = new Map(sentProjects.map((p) => [p.id, p.localVersion]));
      for (const r of res.projects) {
        const p = await db.projects.get(r.id);
        if (!p) continue;
        const unchanged = p.localVersion === snapP.get(r.id);
        if (r.status === 'ok') {
          await db.projects.update(r.id, {
            serverVersion: r.version,
            ...(unchanged ? { dirty: 0 } : {}),
          });
          report.pushed++;
        } else if (r.status === 'conflict') {
          // A stale delete: the project changed elsewhere, so it comes back as the server has it.
          const s = r.server;
          await db.projects.update(r.id, {
            serverVersion: s.version,
            ...(unchanged
              ? {
                  name: s.name,
                  description: s.description,
                  defaultLanguage: s.defaultLanguage,
                  deletedAt: s.deleted ? (p.deletedAt ?? Date.now()) : null,
                  localVersion: p.localVersion + 1,
                  dirty: 0 as const,
                }
              : {}),
          });
        } else if (PERMANENT.has(r.reason)) report.rejected++;
      }

      const snapF = new Map(sentFiles.map((f) => [f.id, f.localVersion]));
      for (const r of res.files) {
        const f = await db.files.get(r.id);
        if (!f) continue;
        if (r.status === 'ok') {
          await db.files.update(r.id, {
            serverVersion: r.version,
            ...(f.localVersion === snapF.get(r.id) ? { dirty: 0 } : {}),
          });
          report.pushed++;
        } else if (r.status === 'conflict') {
          await db.conflicts.put({
            fileId: f.id,
            projectId: f.projectId,
            theirs: theirsOf(r.server),
            detectedAt: Date.now(),
          });
          report.conflicts++;
        } else if (r.status === 'name_taken') {
          // Another device made a file with this name here: this one becomes "name (1)".
          const siblings = (await db.files.where('projectId').equals(f.projectId).toArray())
            .filter((s) => s.deletedAt === null && s.parentId === f.parentId && s.id !== f.id)
            .map((s) => s.name);
          const name = uniqueName(f.name, new Set([...siblings, f.name]));
          await db.files.update(f.id, {
            name,
            languageId: f.kind === 'file' ? (languageFromFileName(name)?.id ?? null) : null,
            localVersion: f.localVersion + 1,
          });
          changed.push(f.id);
        } else if (PERMANENT.has(r.reason)) report.rejected++;
      }
    });
    await notify(changed);
  }

  async function pushAll(userId: string, report: SyncReport) {
    // Items refused or in conflict stay dirty; send each at most once per round.
    const tried = new Set<string>();
    for (;;) {
      const { projects, files } = await collect(userId);
      const ps = projects.filter((p) => !tried.has(p.id)).slice(0, SYNC.pushMaxItems);
      const fs = ps.length ? [] : (batches(files.filter((f) => !tried.has(f.id)))[0] ?? []);
      if (!ps.length && !fs.length) return;
      ps.forEach((p) => tried.add(p.id));
      fs.forEach((f) => tried.add(f.id));
      const res = await api.syncPush({ projects: ps.map(projectItem), files: fs.map(fileItem) });
      await applyPush(ps, fs, res, report);
    }
  }

  const projectRecord = (
    s: SyncProject,
    local: ProjectRecord | undefined,
    userId: string,
  ): ProjectRecord => ({
    id: s.id,
    name: s.name,
    description: s.description,
    defaultLanguage: s.defaultLanguage,
    createdAt: local?.createdAt ?? time(s.updatedAt),
    updatedAt: Math.max(local?.updatedAt ?? 0, time(s.updatedAt)),
    deletedAt: s.deleted ? (local?.deletedAt ?? time(s.updatedAt)) : null,
    localVersion: (local?.localVersion ?? 0) + 1,
    serverVersion: s.version,
    dirty: 0,
    ownerId: userId,
  });

  const fileRecord = (s: SyncFile, local: FileRecord | undefined): FileRecord => ({
    id: s.id,
    projectId: s.projectId,
    parentId: s.parentId,
    name: s.name,
    kind: s.kind,
    languageId: s.kind === 'file' ? (languageFromFileName(s.name)?.id ?? null) : null,
    content: s.content,
    contentSize: byteLength(s.content),
    cursor: Math.min(local?.cursor ?? 0, s.content.length),
    scrollTop: local?.scrollTop ?? 0,
    localVersion: (local?.localVersion ?? 0) + 1,
    serverVersion: s.version,
    dirty: 0,
    remoteRev: (local?.remoteRev ?? 0) + 1,
    deletedAt: s.deleted ? (local?.deletedAt ?? time(s.updatedAt)) : null,
    createdAt: local?.createdAt ?? time(s.updatedAt),
    updatedAt: time(s.updatedAt),
  });

  const newer = (local: { serverVersion: number | null } | undefined, version: number) =>
    !local || local.serverVersion === null || local.serverVersion < version;

  async function applyPull(userId: string, page: PullResponse): Promise<string[]> {
    const changed: string[] = [];
    await db.transaction(
      'rw',
      [db.projects, db.files, db.conflicts, db.tabs, db.meta],
      async () => {
        for (const s of page.projects) {
          const local = await db.projects.get(s.id);
          if (local?.dirty === 1 || !newer(local, s.version)) continue;
          await db.projects.put(projectRecord(s, local, userId));
        }
        for (const s of page.files) {
          const local = await db.files.get(s.id);
          const conflict = await db.conflicts.get(s.id);
          if (conflict) {
            // Still unresolved: show the newest server copy as "theirs".
            if (conflict.theirs.version < s.version)
              await db.conflicts.update(s.id, { theirs: theirsOf(s) });
            continue;
          }
          if (local?.dirty === 1 || !newer(local, s.version)) continue;
          await db.files.put(fileRecord(s, local));
          if (s.deleted) await db.tabs.delete(s.id);
          changed.push(s.id);
        }
        await db.meta.put({ key: cursorKey(userId), value: page.cursor });
      },
    );
    return changed;
  }

  async function pullAll(userId: string, report: SyncReport) {
    let since = await getCursor(userId);
    for (;;) {
      const page = await api.syncPull(since);
      const changed = await applyPull(userId, page);
      report.pulled += changed.length;
      await notify(changed);
      since = page.cursor;
      if (!page.hasMore) return;
    }
  }

  return {
    async syncOnce(userId: string): Promise<SyncReport> {
      const report: SyncReport = { pushed: 0, pulled: 0, conflicts: 0, rejected: 0 };
      await pushAll(userId, report);
      await pullAll(userId, report);
      return report;
    },

    /** Live projects made while signed out (they stay on this device until uploaded). */
    localOnly: () =>
      db.projects.filter((p) => p.ownerId === null && p.deletedAt === null).toArray(),

    /** Anonymous → account (Blueprint §14): the projects and their files join the next push. */
    async uploadLocal(userId: string): Promise<number> {
      return db.transaction('rw', db.projects, db.files, async () => {
        const local = await db.projects
          .filter((p) => p.ownerId === null && p.deletedAt === null)
          .toArray();
        const ids = local.map((p) => p.id);
        await db.projects.where('id').anyOf(ids).modify({ ownerId: userId, dirty: 1 });
        await db.files.where('projectId').anyOf(ids).modify({ dirty: 1 });
        return ids.length;
      });
    },

    /** The account was deleted: its synced copies leave this device too; local-only work stays. */
    async forgetAccount(userId: string): Promise<number> {
      return db.transaction(
        'rw',
        [db.projects, db.files, db.tabs, db.conflicts, db.meta],
        async () => {
          const ids = await db.projects.where('ownerId').equals(userId).primaryKeys();
          await db.files.where('projectId').anyOf(ids).delete();
          await db.tabs.where('projectId').anyOf(ids).delete();
          await db.conflicts.where('projectId').anyOf(ids).delete();
          await db.projects.bulkDelete(ids);
          await db.meta.bulkDelete([cursorKey(userId), `uploadAsked:${userId}`]);
          return ids.length;
        },
      );
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
