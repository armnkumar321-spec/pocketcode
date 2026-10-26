import { describe, expect, it } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { Client, setupApp, signedInClient } from './helpers';

const { app } = await setupApp();

async function projectWithFile(c: Client) {
  const project = (await c.post('/projects', { name: 'Arrays', defaultLanguage: 'cpp17' })).json();
  const file = (
    await c.post(`/projects/${project.id}/files`, { name: 'main.cpp', content: 'int main(){}' })
  ).json();
  return { project, file };
}

describe('projects and files', () => {
  it('creates, lists, renames and soft-deletes projects', async () => {
    const c = await signedInClient(app);
    const id = uuidv7();
    const created = await c.post('/projects', { id, name: 'DSA', defaultLanguage: 'python3' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id, name: 'DSA', version: 1, description: '' });

    const patched = await c.patch(`/projects/${id}`, { name: 'DSA 2' });
    expect(patched.json()).toMatchObject({ name: 'DSA 2', version: 2 });
    expect((await c.get('/projects')).json().projects.map((p: { name: string }) => p.name)).toEqual(
      ['DSA 2'],
    );

    expect((await c.delete(`/projects/${id}`)).statusCode).toBe(204);
    expect((await c.get(`/projects/${id}`)).statusCode).toBe(404);
    expect((await c.get('/projects')).json().projects).toEqual([]);
  });

  it('manages files with folders, language detection, unique names and size caps', async () => {
    const c = await signedInClient(app);
    const { project, file } = await projectWithFile(c);
    expect(file).toMatchObject({
      name: 'main.cpp',
      languageId: 'cpp17',
      version: 1,
      contentSizeBytes: 12,
    });

    const folder = (
      await c.post(`/projects/${project.id}/files`, { name: 'lib', kind: 'folder' })
    ).json();
    const nested = await c.post(`/projects/${project.id}/files`, {
      name: 'util.py',
      parentId: folder.id,
      content: 'x=1',
    });
    expect(nested.json()).toMatchObject({ parentId: folder.id, languageId: 'python3' });

    const dup = await c.post(`/projects/${project.id}/files`, { name: 'MAIN.cpp' });
    expect(dup.statusCode).toBe(409);
    expect((await c.post(`/projects/${project.id}/files`, { name: 'a/b.cpp' })).statusCode).toBe(
      400,
    );
    expect(
      (await c.post(`/projects/${project.id}/files`, { name: 'x.c', parentId: file.id }))
        .statusCode,
    ).toBe(400);
    const big = await c.post(`/projects/${project.id}/files`, {
      name: 'big.txt',
      content: 'é'.repeat(140 * 1024),
    });
    expect(big.statusCode).toBe(413);

    const tree = (await c.get(`/projects/${project.id}/files`)).json().files;
    expect(tree.map((f: { name: string }) => f.name).sort()).toEqual([
      'lib',
      'main.cpp',
      'util.py',
    ]);
    expect(tree[0]).not.toHaveProperty('content');

    expect((await c.delete(`/files/${folder.id}`)).statusCode).toBe(204);
    const after = (await c.get(`/projects/${project.id}/files`)).json().files;
    expect(after.map((f: { name: string }) => f.name)).toEqual(['main.cpp']);
    // The freed name can be reused.
    expect(
      (await c.post(`/projects/${project.id}/files`, { name: 'lib', kind: 'folder' })).statusCode,
    ).toBe(201);
  });

  it('updates with optimistic concurrency and reports conflicts without overwriting', async () => {
    const c = await signedInClient(app);
    const { file } = await projectWithFile(c);
    const v2 = await c.patch(`/files/${file.id}`, {
      baseVersion: 1,
      content: 'int main(){return 0;}',
    });
    expect(v2.json()).toMatchObject({ version: 2, content: 'int main(){return 0;}' });

    const stale = await c.patch(`/files/${file.id}`, {
      baseVersion: 1,
      content: 'overwrite attempt',
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toMatchObject({
      code: 'VERSION_CONFLICT',
      details: { serverVersion: 2, serverContentHash: v2.json().contentHash },
    });
    expect((await c.get(`/files/${file.id}`)).json().content).toBe('int main(){return 0;}');

    const renamed = await c.patch(`/files/${file.id}`, { baseVersion: 2, name: 'Main.java' });
    expect(renamed.json()).toMatchObject({ name: 'Main.java', languageId: 'java', version: 3 });
  });

  it('requires a session', async () => {
    const anon = new Client(app);
    for (const res of [
      await anon.get('/projects'),
      await anon.post('/projects', { name: 'x', defaultLanguage: 'c' }),
    ]) {
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHENTICATED');
    }
  });
});

describe('IDOR: another user can never see or touch your rows (404, not 403)', () => {
  it('covers every owner-scoped project and file endpoint', async () => {
    const alice = await signedInClient(app);
    const bob = await signedInClient(app);
    const { project, file } = await projectWithFile(alice);
    const folder = (
      await alice.post(`/projects/${project.id}/files`, { name: 'lib', kind: 'folder' })
    ).json();

    const attempts = [
      () => bob.get(`/projects/${project.id}`),
      () => bob.patch(`/projects/${project.id}`, { name: 'pwned' }),
      () => bob.delete(`/projects/${project.id}`),
      () => bob.get(`/projects/${project.id}/files`),
      () => bob.post(`/projects/${project.id}/files`, { name: 'evil.cpp' }),
      () => bob.get(`/files/${file.id}`),
      () => bob.patch(`/files/${file.id}`, { baseVersion: 1, content: 'pwned' }),
      () => bob.delete(`/files/${file.id}`),
      () => bob.delete(`/files/${folder.id}`),
    ];
    for (const attempt of attempts) {
      const res = await attempt();
      expect(res.statusCode, res.body).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }

    // Bob's own project cannot adopt Alice's folder as a parent either.
    const bobs = (await bob.post('/projects', { name: 'Mine', defaultLanguage: 'c' })).json();
    expect(
      (await bob.post(`/projects/${bobs.id}/files`, { name: 'x.c', parentId: folder.id }))
        .statusCode,
    ).toBe(404);
    // Re-using Alice's id never overwrites her project.
    expect(
      (await bob.post('/projects', { id: project.id, name: 'Hijack', defaultLanguage: 'c' }))
        .statusCode,
    ).toBe(409);
    expect(
      (await bob.get('/projects')).json().projects.map((p: { name: string }) => p.name),
    ).toEqual(['Mine']);

    // Alice's data is untouched.
    expect((await alice.get(`/projects/${project.id}`)).json().name).toBe('Arrays');
    expect((await alice.get(`/files/${file.id}`)).json()).toMatchObject({
      content: 'int main(){}',
      version: 1,
    });
  });

  it('scopes preferences and profile to the session user', async () => {
    const alice = await signedInClient(app);
    const bob = await signedInClient(app);
    const patched = await alice.patch('/me/preferences', {
      editor: { fontSize: 20 },
      locale: 'hi',
    });
    expect(patched.json()).toMatchObject({ editor: { fontSize: 20 }, locale: 'hi' });
    expect((await bob.get('/me/preferences')).json()).toMatchObject({
      editor: { fontSize: 16 },
      locale: 'en',
    });
    expect((await alice.patch('/me/preferences', { editor: { fontSize: 99 } })).statusCode).toBe(
      400,
    );
    expect((await alice.patch('/me', { displayName: 'Alice' })).json().displayName).toBe('Alice');
    expect((await bob.get('/me')).json().displayName).toBeNull();
  });
});
