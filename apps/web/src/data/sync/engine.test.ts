import { describe, expect, it, vi } from 'vitest';
import type { PullResponse, PushBody, PushResponse, SyncFile } from '@pocketcode/shared/api';
import { lineDiff } from '../../lib/lineDiff';
import type { PocketDB } from '../db';
import { createFilesRepo } from '../filesRepo';
import { createMetaRepo } from '../metaRepo';
import { createProjectsRepo } from '../projectsRepo';
import { freshDb } from '../testDb';
import { conflictName, createConflictsRepo } from './conflicts';
import { createSyncEngine, type SyncApi } from './engine';

const USER = '0190c7e2-0000-7000-8000-0000000000aa';
const EMPTY_PULL: PullResponse = { projects: [], files: [], cursor: 0, hasMore: false };
const iso = new Date(0).toISOString();

/** A scripted server: every push answers "ok" with version base+1 unless `answer` says otherwise. */
function fakeApi(opts: {
  answer?: (body: PushBody) => Partial<PushResponse> | void | Promise<Partial<PushResponse> | void>;
  pulls?: PullResponse[];
}) {
  const pushes: PushBody[] = [];
  const pulls = [...(opts.pulls ?? [])];
  const api: SyncApi = {
    async syncPush(body) {
      pushes.push(body);
      const custom = (await opts.answer?.(body)) ?? {};
      return {
        projects:
          custom.projects ??
          (body.projects ?? []).map((p) => ({
            id: p.id,
            status: 'ok' as const,
            version: (p.baseVersion ?? 0) + 1,
          })),
        files:
          custom.files ??
          (body.files ?? []).map((f) => ({
            id: f.id,
            status: 'ok' as const,
            version: (f.baseVersion ?? 0) + 1,
          })),
      };
    },
    syncPull: vi.fn(async (since: number) => pulls.shift() ?? { ...EMPTY_PULL, cursor: since }),
  };
  return { api, pushes };
}

async function signedInProject(db: PocketDB) {
  await createMetaRepo(db).setAccountId(USER);
  const res = await createProjectsRepo(db).create({ name: 'Arrays', languageId: 'cpp17' });
  if (!res.ok) throw new Error(res.error);
  return res.value;
}

const serverFile = (over: Partial<SyncFile> & Pick<SyncFile, 'id' | 'projectId'>): SyncFile => ({
  parentId: null,
  name: 'main.cpp',
  kind: 'file',
  content: 'server text',
  contentHash: 'h',
  version: 2,
  deleted: false,
  updatedAt: iso,
  ...over,
});

describe('sync engine: push', () => {
  it('pushes the account’s dirty rows and marks them clean; device-only projects stay local', async () => {
    const db = freshDb();
    // Made while signed out: belongs to this device only.
    await createProjectsRepo(db).create({ name: 'Local', languageId: 'python3' });
    const { project, file } = await signedInProject(db);
    const { api, pushes } = fakeApi({});
    const notify = vi.fn(async () => {});
    const report = await createSyncEngine({ db, api, notify }).syncOnce(USER);

    expect(
      pushes.map((b) => [b.projects?.map((p) => p.name), b.files?.map((f) => f.name)]),
    ).toEqual([
      [['Arrays'], []],
      [[], ['main.cpp']],
    ]);
    expect(report).toMatchObject({ pushed: 2, conflicts: 0 });
    expect(await db.projects.get(project.id)).toMatchObject({ dirty: 0, serverVersion: 1 });
    expect(await db.files.get(file.id)).toMatchObject({ dirty: 0, serverVersion: 1 });
  });

  it('keeps a row dirty when it was edited while its push was in flight', async () => {
    const db = freshDb();
    const { file } = await signedInProject(db);
    const files = createFilesRepo(db);
    const { api } = fakeApi({
      answer: async (body) => {
        if (body.files?.length) await files.saveContent(file.id, 'typed meanwhile', 0);
      },
    });
    await createSyncEngine({ db, api, notify: async () => {} }).syncOnce(USER);
    expect(await db.files.get(file.id)).toMatchObject({
      dirty: 1,
      serverVersion: 1,
      content: 'typed meanwhile',
    });
  });

  it('stores a conflict with the server copy and holds that file back until resolved', async () => {
    const db = freshDb();
    const { project, file } = await signedInProject(db);
    const server = serverFile({
      id: file.id,
      projectId: project.id,
      content: 'theirs',
      version: 3,
    });
    const { api, pushes } = fakeApi({
      answer: (body) =>
        body.files?.length ? { files: [{ id: file.id, status: 'conflict', server }] } : undefined,
    });
    const engine = createSyncEngine({ db, api, notify: async () => {} });
    expect((await engine.syncOnce(USER)).conflicts).toBe(1);
    expect(await db.conflicts.get(file.id)).toMatchObject({
      projectId: project.id,
      theirs: { content: 'theirs', version: 3, deleted: false },
    });

    pushes.length = 0;
    await engine.syncOnce(USER);
    expect(pushes.flatMap((b) => b.files ?? [])).toEqual([]);
  });

  it('renames a file whose name another device took, then pushes it again', async () => {
    const db = freshDb();
    const { file } = await signedInProject(db);
    let first = true;
    const { api, pushes } = fakeApi({
      answer: (body) => {
        if (!body.files?.length || !first) return;
        first = false;
        return { files: [{ id: file.id, status: 'name_taken' }] };
      },
    });
    const notify = vi.fn(async () => {});
    const engine = createSyncEngine({ db, api, notify });
    await engine.syncOnce(USER);
    expect(await db.files.get(file.id)).toMatchObject({ name: 'main (1).cpp', dirty: 1 });
    expect(notify).toHaveBeenCalledWith([file.id]);
    await engine.syncOnce(USER);
    expect(pushes.at(-1)?.files?.[0]).toMatchObject({ name: 'main (1).cpp' });
    expect(await db.files.get(file.id)).toMatchObject({ dirty: 0 });
  });

  it('uploads device-only projects to the account on request', async () => {
    const db = freshDb();
    const res = await createProjectsRepo(db).create({ name: 'Local', languageId: 'python3' });
    if (!res.ok) throw new Error(res.error);
    const { api, pushes } = fakeApi({});
    const engine = createSyncEngine({ db, api, notify: async () => {} });
    expect((await engine.localOnly()).map((p) => p.name)).toEqual(['Local']);
    expect(await engine.uploadLocal(USER)).toBe(1);
    await engine.syncOnce(USER);
    expect(pushes.flatMap((b) => b.files ?? []).map((f) => f.name)).toEqual(['main.py']);
    expect(await engine.localOnly()).toEqual([]);
  });
});

describe('sync engine: pull', () => {
  it('applies remote rows, skips dirty local ones, bumps remoteRev and stores the cursor', async () => {
    const db = freshDb();
    const { project, file } = await signedInProject(db);
    // `file` is dirty (never pushed); a remote edit to it must not overwrite it.
    const remoteNew = serverFile({
      id: '0190c7e2-0000-7000-8000-0000000000f1',
      projectId: project.id,
      name: 'b.py',
    });
    const remoteSame = serverFile({ id: file.id, projectId: project.id, content: 'clobber' });
    const { api } = fakeApi({
      answer: () => ({ projects: [], files: [] }),
      pulls: [{ projects: [], files: [remoteNew, remoteSame], cursor: 42, hasMore: false }],
    });
    const notify = vi.fn(async () => {});
    const report = await createSyncEngine({ db, api, notify }).syncOnce(USER);

    expect(report.pulled).toBe(1);
    expect(await db.files.get(remoteNew.id)).toMatchObject({
      name: 'b.py',
      languageId: 'python3',
      content: 'server text',
      dirty: 0,
      serverVersion: 2,
      remoteRev: 1,
    });
    expect((await db.files.get(file.id))!.content).not.toBe('clobber');
    expect(notify).toHaveBeenCalledWith([remoteNew.id]);
    expect((await db.meta.get(`syncCursor:${USER}`))?.value).toBe(42);
  });

  it('follows hasMore and keeps the newest server copy on an open conflict', async () => {
    const db = freshDb();
    const { project, file } = await signedInProject(db);
    await db.conflicts.put({
      fileId: file.id,
      projectId: project.id,
      theirs: {
        name: 'main.cpp',
        parentId: null,
        content: 'v2',
        deleted: false,
        version: 2,
        updatedAt: 0,
      },
      detectedAt: 0,
    });
    const { api } = fakeApi({
      answer: () => ({ projects: [], files: [] }),
      pulls: [
        { projects: [], files: [], cursor: 5, hasMore: true },
        {
          projects: [],
          files: [serverFile({ id: file.id, projectId: project.id, content: 'v3', version: 3 })],
          cursor: 9,
          hasMore: false,
        },
      ],
    });
    await createSyncEngine({ db, api, notify: async () => {} }).syncOnce(USER);
    expect(api.syncPull).toHaveBeenCalledWith(5);
    expect((await db.conflicts.get(file.id))?.theirs).toMatchObject({ content: 'v3', version: 3 });
  });
});

describe('editing on top of pulled text', () => {
  it('a save based on an older remoteRev becomes a conflict instead of overwriting', async () => {
    const db = freshDb();
    const { project, file } = await signedInProject(db);
    const files = createFilesRepo(db);
    // A pull stored the other device's text (remoteRev 0 → 1) while the editor still had rev 0.
    await db.files.update(file.id, {
      content: 'from other device',
      serverVersion: 2,
      dirty: 0,
      remoteRev: 1,
    });
    await files.saveContent(file.id, 'my older edit', 0, Date.now(), 0);

    expect(await db.files.get(file.id)).toMatchObject({ content: 'my older edit', dirty: 1 });
    expect(await db.conflicts.get(file.id)).toMatchObject({
      projectId: project.id,
      theirs: { content: 'from other device', version: 2 },
    });
    // With the current rev it is a normal save.
    await db.conflicts.clear();
    await files.saveContent(file.id, 'next', 0, Date.now(), 1);
    expect(await db.conflicts.count()).toBe(0);
  });
});

describe('conflict answers', () => {
  async function conflicted() {
    const db = freshDb();
    const { project, file } = await signedInProject(db);
    await db.files.update(file.id, { content: 'mine', serverVersion: 1, dirty: 1 });
    await db.conflicts.put({
      fileId: file.id,
      projectId: project.id,
      theirs: {
        name: 'main.cpp',
        parentId: null,
        content: 'theirs',
        deleted: false,
        version: 4,
        updatedAt: 0,
      },
      detectedAt: 0,
    });
    return { db, file, repo: createConflictsRepo(db) };
  }

  it('keep mine: pushes mine on top of their version', async () => {
    const { db, file, repo } = await conflicted();
    expect(await repo.keepMine(file.id)).toEqual([file.id]);
    expect(await db.files.get(file.id)).toMatchObject({
      content: 'mine',
      serverVersion: 4,
      dirty: 1,
    });
    expect(await db.conflicts.count()).toBe(0);
  });

  it('keep theirs: stores their copy as synced', async () => {
    const { db, file, repo } = await conflicted();
    await repo.keepTheirs(file.id);
    expect(await db.files.get(file.id)).toMatchObject({
      content: 'theirs',
      serverVersion: 4,
      dirty: 0,
      remoteRev: 1,
    });
  });

  it('keep both: mine becomes "main (conflict).cpp", the original takes theirs', async () => {
    const { db, file, repo } = await conflicted();
    await repo.keepBoth(file.id);
    const all = await db.files.where('projectId').equals(file.projectId).toArray();
    expect(all.map((f) => [f.name, f.content, f.dirty, f.serverVersion]).sort()).toEqual([
      ['main (conflict).cpp', 'mine', 1, null],
      ['main.cpp', 'theirs', 0, 4],
    ]);
  });

  it('names the copy uniquely', () => {
    expect(conflictName('main.cpp', new Set(['main (conflict).cpp']))).toBe(
      'main (conflict) (1).cpp',
    );
    expect(conflictName('Makefile', new Set())).toBe('Makefile (conflict)');
  });
});

describe('sync engine: account deleted', () => {
  it('drops the account’s copies and sync state, keeping device-only projects', async () => {
    const db = freshDb();
    await createProjectsRepo(db).create({ name: 'Local', languageId: 'python3' });
    const { project, file } = await signedInProject(db);
    const engine = createSyncEngine({ db, api: fakeApi({}).api, notify: async () => {} });
    await engine.syncOnce(USER);
    await db.conflicts.put({
      fileId: file.id,
      projectId: project.id,
      theirs: { name: 'x', parentId: null, content: '', deleted: false, version: 1, updatedAt: 0 },
      detectedAt: 0,
    });

    expect(await engine.forgetAccount(USER)).toBe(1);
    expect((await db.projects.toArray()).map((p) => p.name)).toEqual(['Local']);
    expect(await db.files.where('projectId').equals(project.id).count()).toBe(0);
    expect(await db.tabs.where('projectId').equals(project.id).count()).toBe(0);
    expect(await db.conflicts.count()).toBe(0);
    expect(await db.meta.get(`syncCursor:${USER}`)).toBeUndefined();
  });
});

describe('lineDiff', () => {
  it('marks only the changed lines', () => {
    expect(lineDiff('a\nb\nc', 'a\nB\nc')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'theirs', text: 'B' },
      { kind: 'mine', text: 'b' },
      { kind: 'same', text: 'c' },
    ]);
    expect(lineDiff('x', 'x')).toEqual([{ kind: 'same', text: 'x' }]);
    expect(lineDiff('', 'new')).toEqual([
      { kind: 'theirs', text: 'new' },
      { kind: 'mine', text: '' },
    ]);
  });

  it('gives up (null) on inputs too large to compare cheaply', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join('\n');
    const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join('\n');
    expect(lineDiff(a, b)).toBeNull();
  });
});
