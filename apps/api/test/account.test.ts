import { describe, expect, it } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { eq } from 'drizzle-orm';
import { files, projects, sessions } from '../src/db/schema';
import type { AccountExport } from '@pocketcode/shared/api';
import { Client, PASSWORD, setupApp, signedInClient, uniqueEmail } from './helpers';

const { app, deps } = await setupApp();

async function withProject(c: Client) {
  const p = uuidv7();
  const live = uuidv7();
  const gone = uuidv7();
  const res = await c.post('/sync/push', {
    projects: [
      {
        id: p,
        baseVersion: null,
        name: 'Mine',
        description: '',
        defaultLanguage: 'python3',
        deleted: false,
      },
    ],
    files: [
      {
        id: live,
        projectId: p,
        parentId: null,
        name: 'main.py',
        kind: 'file',
        baseVersion: null,
        content: 'print(1)',
        deleted: false,
      },
      {
        id: gone,
        projectId: p,
        parentId: null,
        name: 'old.py',
        kind: 'file',
        baseVersion: null,
        content: 'x',
        deleted: true,
      },
    ],
  });
  expect(res.statusCode).toBe(200);
  return { p, live, gone };
}

describe('account export', () => {
  it('returns the account’s live projects and files as a download, and nobody else’s', async () => {
    const email = uniqueEmail('export');
    const c = await signedInClient(app, email);
    const { p, live } = await withProject(c);
    await withProject(await signedInClient(app));

    const res = await c.get('/me/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="pocketcode-export-/);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json() as AccountExport;
    expect(body).toMatchObject({ format: 'pocketcode-export', version: 1, account: { email } });
    expect(body.projects).toHaveLength(1);
    expect(body.projects[0]).toMatchObject({ id: p, name: 'Mine' });
    expect(body.projects[0]!.files).toEqual([
      expect.objectContaining({ id: live, name: 'main.py', content: 'print(1)' }),
    ]);
    expect(body.submissions).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('passwordHash');
  });

  it('requires a session', async () => {
    expect((await new Client(app).get('/me/export')).statusCode).toBe(401);
  });
});

describe('account deletion', () => {
  it('needs the password, then erases every row, ends all sessions and frees the email', async () => {
    const email = uniqueEmail('delete');
    const a = await signedInClient(app, email);
    const b = new Client(app);
    expect((await b.post('/auth/login', { email, password: PASSWORD })).statusCode).toBe(200);
    const { p } = await withProject(a);
    const me = (await a.get('/me')).json() as { id: string };

    const wrong = await a.request('DELETE', '/me', { password: 'not it' });
    expect(wrong.statusCode).toBe(401);
    expect((await a.get('/me')).statusCode).toBe(200);

    const res = await a.request('DELETE', '/me', { password: PASSWORD });
    expect(res.statusCode).toBe(204);
    expect(a.cookie).toBeNull();
    expect((await b.get('/me')).statusCode).toBe(401);
    expect((await b.post('/auth/login', { email, password: PASSWORD })).statusCode).toBe(401);

    expect(await deps.db.select().from(projects).where(eq(projects.id, p))).toEqual([]);
    expect(await deps.db.select().from(files).where(eq(files.projectId, p))).toEqual([]);
    expect(await deps.db.select().from(sessions).where(eq(sessions.userId, me.id))).toEqual([]);

    const again = await new Client(app).post('/auth/signup', { email, password: PASSWORD });
    expect(again.statusCode).toBe(202);
  });

  it('requires a session and a JSON body', async () => {
    expect(
      (await new Client(app).request('DELETE', '/me', { password: PASSWORD })).statusCode,
    ).toBe(401);
    const c = await signedInClient(app);
    expect((await c.request('DELETE', '/me', {})).statusCode).toBe(400);
    expect((await c.get('/me')).statusCode).toBe(200);
  });
});
