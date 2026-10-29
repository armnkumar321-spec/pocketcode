import { describe, expect, it } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { eq, sql } from 'drizzle-orm';
import { files, projects } from '../src/db/schema';
import { purgeTombstones } from '../src/modules/sync/service';
import type { PullResponse, PushResponse } from '@pocketcode/shared/api';
import { Client, PASSWORD, setupApp, signedInClient, uniqueEmail } from './helpers';

const { app, deps } = await setupApp();

/** Two devices of one user: separate cookies and IPs, same account. */
async function twoDevices() {
  const email = uniqueEmail('sync');
  const a = await signedInClient(app, email);
  const b = new Client(app);
  expect((await b.post('/auth/login', { email, password: PASSWORD })).statusCode).toBe(200);
  return { a, b };
}

const project = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  baseVersion: null,
  name: 'Arrays',
  description: '',
  defaultLanguage: 'cpp17',
  deleted: false,
  ...over,
});
const file = (id: string, projectId: string, over: Record<string, unknown> = {}) => ({
  id,
  projectId,
  parentId: null,
  name: 'main.cpp',
  kind: 'file',
  baseVersion: null,
  content: 'int main(){}',
  deleted: false,
  ...over,
});

const push = async (c: Client, body: unknown) => {
  const res = await c.post('/sync/push', body);
  expect(res.statusCode).toBe(200);
  return res.json() as PushResponse;
};
const pull = async (c: Client, since = 0) => {
  const res = await c.get(`/sync/pull?since=${since}`);
  expect(res.statusCode).toBe(200);
  return res.json() as PullResponse;
};

describe('sync', () => {
  it('pushes new rows, then another device pulls them and only newer changes after its cursor', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    const f = uuidv7();
    const res = await push(a, { projects: [project(p)], files: [file(f, p)] });
    expect(res).toEqual({
      projects: [{ id: p, status: 'ok', version: 1 }],
      files: [{ id: f, status: 'ok', version: 1 }],
    });

    const first = await pull(b);
    expect(first.projects).toMatchObject([{ id: p, name: 'Arrays', version: 1, deleted: false }]);
    expect(first.files).toMatchObject([{ id: f, content: 'int main(){}', version: 1 }]);
    expect(first.hasMore).toBe(false);
    expect((await pull(b, first.cursor)).files).toEqual([]);

    await push(a, { files: [file(f, p, { baseVersion: 1, content: 'int main(){return 0;}' })] });
    const next = await pull(b, first.cursor);
    expect(next.files).toMatchObject([{ id: f, version: 2, content: 'int main(){return 0;}' }]);
    expect(next.cursor).toBeGreaterThan(first.cursor);
  });

  it('rejects a stale edit as a conflict carrying the server copy, never overwriting', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    const f = uuidv7();
    await push(a, { projects: [project(p)], files: [file(f, p)] });
    await push(a, { files: [file(f, p, { baseVersion: 1, content: 'from A' })] });

    const res = await push(b, { files: [file(f, p, { baseVersion: 1, content: 'from B' })] });
    expect(res.files).toMatchObject([
      { id: f, status: 'conflict', server: { version: 2, content: 'from A' } },
    ]);
    expect((await pull(b)).files).toMatchObject([{ id: f, content: 'from A', version: 2 }]);

    // "Keep mine": re-push on top of the version the conflict showed.
    const keep = await push(b, { files: [file(f, p, { baseVersion: 2, content: 'from B' })] });
    expect(keep.files).toEqual([{ id: f, status: 'ok', version: 3 }]);
  });

  it('accepts identical content whatever the version (retries, same edit twice)', async () => {
    const { a } = await twoDevices();
    const p = uuidv7();
    const f = uuidv7();
    const body = { projects: [project(p)], files: [file(f, p)] };
    await push(a, body);
    // The response was lost, so the device sends the same create again.
    expect(await push(a, body)).toEqual({
      projects: [{ id: p, status: 'ok', version: 1 }],
      files: [{ id: f, status: 'ok', version: 1 }],
    });
  });

  it('syncs tombstones; a stale delete is refused; an edit revives a deleted folder and project', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    const dir = uuidv7();
    const f = uuidv7();
    await push(a, {
      projects: [project(p)],
      files: [
        file(dir, p, { name: 'src', kind: 'folder', content: '' }),
        file(f, p, { parentId: dir }),
      ],
    });
    await push(a, { files: [file(f, p, { parentId: dir, baseVersion: 1, content: 'v2' })] });

    // B deletes based on version 1, but A changed the file meanwhile: conflict, nothing deleted.
    const stale = await push(b, {
      files: [file(f, p, { parentId: dir, baseVersion: 1, deleted: true })],
    });
    expect(stale.files[0]).toMatchObject({ status: 'conflict', server: { deleted: false } });

    // A deletes the whole project and folder; B (up to date) then edits the file.
    await push(a, {
      projects: [project(p, { baseVersion: 1, deleted: true })],
      files: [
        file(dir, p, { name: 'src', kind: 'folder', content: '', baseVersion: 1, deleted: true }),
      ],
    });
    const deleted = await pull(b);
    expect(deleted.projects).toMatchObject([{ id: p, deleted: true }]);
    const edit = await push(b, {
      files: [file(f, p, { parentId: dir, baseVersion: 2, content: 'v3' })],
    });
    expect(edit.files).toMatchObject([{ status: 'ok', version: 3 }]);
    const revived = await pull(a, deleted.cursor);
    expect(revived.projects).toMatchObject([{ id: p, deleted: false }]);
    expect(revived.files.find((x) => x.id === dir)).toMatchObject({ deleted: false });
  });

  it('refuses a stale project delete but applies stale renames (last writer wins)', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    await push(a, { projects: [project(p)] });
    await push(a, { projects: [project(p, { baseVersion: 1, name: 'Renamed by A' })] });
    const del = await push(b, { projects: [project(p, { baseVersion: 1, deleted: true })] });
    expect(del.projects).toMatchObject([
      { status: 'conflict', server: { name: 'Renamed by A', deleted: false, version: 2 } },
    ]);
    const rename = await push(b, { projects: [project(p, { baseVersion: 1, name: 'By B' })] });
    expect(rename.projects).toEqual([{ id: p, status: 'ok', version: 3 }]);
  });

  it('reports name clashes and bad parents per item without failing the batch', async () => {
    const { a } = await twoDevices();
    const p = uuidv7();
    const first = uuidv7();
    const clash = uuidv7();
    const orphan = uuidv7();
    const res = await push(a, {
      projects: [project(p)],
      files: [
        file(first, p),
        file(clash, p, { name: 'MAIN.cpp' }),
        file(orphan, p, { parentId: uuidv7(), name: 'x.py' }),
        file(uuidv7(), uuidv7(), { name: 'y.py' }),
      ],
    });
    expect(res.files.map((r) => (r.status === 'rejected' ? r.reason : r.status))).toEqual([
      'ok',
      'name_taken',
      'missing_parent',
      'missing_project',
    ]);
    expect((await pull(a)).files.map((f) => f.id)).toEqual([first]);
  });

  it('never exposes or touches another user’s rows (IDOR)', async () => {
    const { a } = await twoDevices();
    const mallory = await signedInClient(app);
    const p = uuidv7();
    const f = uuidv7();
    await push(a, { projects: [project(p)], files: [file(f, p, { content: 'secret' })] });

    expect((await pull(mallory)).files).toEqual([]);
    const res = await push(mallory, {
      projects: [project(p, { baseVersion: 1, name: 'pwned' })],
      files: [file(f, p, { baseVersion: 1, content: 'pwned' })],
    });
    expect(res.projects).toEqual([{ id: p, status: 'rejected', reason: 'forbidden' }]);
    expect(res.files).toEqual([{ id: f, status: 'rejected', reason: 'forbidden' }]);
    expect(JSON.stringify(res)).not.toContain('secret');
    expect((await pull(a)).files).toMatchObject([{ content: 'secret', version: 1 }]);
  });

  it('pages large pulls with a cursor', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    await push(a, { projects: [project(p)] });
    for (let batch = 0; batch < 3; batch++) {
      await push(a, {
        files: Array.from({ length: 100 }, (_, i) =>
          file(uuidv7(), p, { name: `f${batch}-${i}.py`, content: '' }),
        ),
      });
    }
    const seen = new Set<string>();
    let since = 0;
    let pages = 0;
    for (;;) {
      const page = await pull(b, since);
      page.files.forEach((f) => seen.add(f.id));
      pages++;
      since = page.cursor;
      if (!page.hasMore) break;
    }
    expect(pages).toBe(2);
    expect(seen.size).toBe(300);
  });

  it('a pull waits for an open write, so its cursor never skips a late commit', async () => {
    const { a, b } = await twoDevices();
    const p = uuidv7();
    const f = uuidv7();
    await push(a, { projects: [project(p)], files: [file(f, p)] });
    const before = await pull(b);

    // A write that has taken its seq but not committed yet.
    let commit!: () => void;
    const gate = new Promise<void>((resolve) => (commit = resolve));
    const writing = deps.db.transaction(async (tx) => {
      await tx
        .update(files)
        .set({ content: 'late', version: sql`${files.version} + 1` })
        .where(eq(files.id, f));
      await gate;
    });
    await new Promise((r) => setTimeout(r, 50));
    let answered = false;
    const pending = pull(b, before.cursor).then((r) => ((answered = true), r));
    await new Promise((r) => setTimeout(r, 100));
    expect(answered).toBe(false);
    commit();
    await writing;
    expect((await pending).files).toMatchObject([{ id: f, content: 'late' }]);
  });

  it('purges tombstones after the TTL, keeping a deleted folder that still has a live file', async () => {
    const { a } = await twoDevices();
    const p = uuidv7();
    const gone = uuidv7();
    const dir = uuidv7();
    const child = uuidv7();
    const keep = uuidv7();
    const old = uuidv7();
    await push(a, {
      projects: [project(p), project(old, { name: 'Old' })],
      files: [
        file(gone, p, { name: 'gone.cpp' }),
        file(dir, p, { name: 'src', kind: 'folder', content: '' }),
        file(child, p, { name: 'live.cpp', parentId: dir }),
        file(keep, p, { name: 'recent.cpp' }),
      ],
    });
    await push(a, {
      projects: [project(old, { name: 'Old', baseVersion: 1, deleted: true })],
      files: [
        file(gone, p, { name: 'gone.cpp', baseVersion: 1, deleted: true }),
        file(dir, p, { name: 'src', kind: 'folder', content: '', baseVersion: 1, deleted: true }),
        file(keep, p, { name: 'recent.cpp', baseVersion: 1, deleted: true }),
      ],
    });
    // A deleted folder with a live child is only reachable through the database (push revives it).
    await deps.db.update(files).set({ deletedAt: new Date() }).where(eq(files.id, dir));
    const longAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await deps.db
      .update(files)
      .set({ deletedAt: longAgo })
      .where(sql`${files.id} in (${gone}, ${dir})`);
    await deps.db.update(projects).set({ deletedAt: longAgo }).where(eq(projects.id, old));

    await purgeTombstones(deps.db, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
    const left = (
      await deps.db.select({ id: files.id }).from(files).where(eq(files.projectId, p))
    ).map((r) => r.id);
    expect(left.sort()).toEqual([dir, child, keep].sort());
    expect(await deps.db.select().from(projects).where(eq(projects.id, old))).toEqual([]);
  });

  it('requires a session', async () => {
    const anon = new Client(app);
    expect((await anon.get('/sync/pull')).statusCode).toBe(401);
    expect((await anon.post('/sync/push', { projects: [], files: [] })).statusCode).toBe(401);
  });
});
