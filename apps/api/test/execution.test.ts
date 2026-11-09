import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { ProviderResult } from '@pocketcode/shared';
import { executions } from '../src/db/schema';
import { pollAfter } from '../src/modules/execution/routes';
import { applyRunResult, sweepRuns } from '../src/modules/execution/resultsWorker';
import { sha256 } from '../src/platform/crypto';
import { Client, setupApp, signedInClient } from './helpers';

const { app, deps, config } = await setupApp();

const runBody = (content = 'int main(){}') => ({
  languageId: 'cpp17',
  files: [{ name: 'main.cpp', content }],
  entry: 'main.cpp',
  stdin: '2 3\n',
});

const okResult: ProviderResult = {
  outcome: 'ok',
  stdout: '5\n',
  stderr: '',
  compileOutput: '',
  exitCode: 0,
  timeMs: 4,
  memoryKb: 3412,
  truncated: false,
};

const complete = (executionId: string, result: ProviderResult = okResult) =>
  applyRunResult(deps.db, deps.redis, {
    type: 'completed',
    executionId,
    provider: 'test',
    at: new Date().toISOString(),
    result,
  });

function guest() {
  const c = new Client(app);
  c.headers['x-device-id'] = randomUUID();
  return c;
}

describe('languages', () => {
  it('lists the six enabled languages with per-language limits', async () => {
    const { languages } = (await new Client(app).get('/languages')).json();
    expect(languages.map((l: { id: string }) => l.id)).toEqual([
      'c',
      'cpp17',
      'java',
      'javascript',
      'python3',
      'typescript',
    ]);
    const java = languages.find((l: { id: string }) => l.id === 'java');
    expect(java.limits).toEqual({ cpuMs: 4000, wallMs: 10000, memoryKb: 262144 });
  });
});

describe('runs', () => {
  it('queues a run with the source in the job only, then reports the result', async () => {
    const c = await signedInClient(app);
    const created = await c.post('/runs', runBody());
    expect(created.statusCode).toBe(202);
    const { id, status, pollAfterMs } = created.json();
    expect({ status, pollAfterMs }).toEqual({ status: 'queued', pollAfterMs: 500 });

    const job = await deps.runQueue.getJob(id);
    expect(job?.data).toMatchObject({
      executionId: id,
      languageId: 'cpp17',
      source: 'int main(){}',
      stdin: '2 3\n',
    });
    const [row] = await deps.db.select().from(executions).where(eq(executions.id, id));
    expect(row).not.toHaveProperty('source');

    expect((await c.get(`/runs/${id}`)).json()).toMatchObject({
      status: 'queued',
      outcome: null,
      pollAfterMs: 500,
    });
    await applyRunResult(deps.db, deps.redis, {
      type: 'started',
      executionId: id,
      provider: 'test',
      at: new Date().toISOString(),
    });
    expect((await c.get(`/runs/${id}`)).json().status).toBe('running');
    await complete(id);
    expect((await c.get(`/runs/${id}`)).json()).toMatchObject({
      status: 'completed',
      outcome: 'ok',
      stdout: '5\n',
      exitCode: 0,
      timeMs: 4,
      pollAfterMs: null,
    });

    // Results are idempotent: a late duplicate never overwrites a completed run.
    await complete(id, { ...okResult, stdout: 'late duplicate' });
    expect((await c.get(`/runs/${id}`)).json().stdout).toBe('5\n');
  });

  it('allows one run at a time per user, released when the result lands', async () => {
    const c = await signedInClient(app);
    const first = (await c.post('/runs', runBody())).json();
    const second = await c.post('/runs', runBody());
    expect(second.statusCode).toBe(429);
    expect(second.json().error).toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { reason: 'concurrent' },
    });
    await complete(first.id);
    expect((await c.post('/runs', runBody())).statusCode).toBe(202);
  });

  it('caps output at 64 KB and marks it truncated', async () => {
    const c = await signedInClient(app);
    const { id } = (await c.post('/runs', runBody())).json();
    await complete(id, { ...okResult, stdout: 'x'.repeat(200 * 1024) });
    const run = (await c.get(`/runs/${id}`)).json();
    expect(run.stdout).toHaveLength(64 * 1024);
    expect(run.truncated).toBe(true);
  });

  it('validates sizes and entry', async () => {
    const c = await signedInClient(app);
    expect((await c.post('/runs', { ...runBody(), entry: 'other.cpp' })).statusCode).toBe(400);
    expect((await c.post('/runs', runBody('a'.repeat(70 * 1024)))).statusCode).toBe(400);
    expect((await c.post('/runs', { ...runBody(), languageId: 'cobol' })).statusCode).toBe(400);
  });
});

describe('guest runs and ownership', () => {
  it('needs a device id; only the same device (or user) can read a run', async () => {
    const anon = new Client(app);
    expect((await anon.post('/runs', runBody())).statusCode).toBe(401);

    const device = guest();
    const { id } = (await device.post('/runs', runBody())).json();
    expect((await device.get(`/runs/${id}`)).statusCode).toBe(200);
    expect((await guest().get(`/runs/${id}`)).statusCode).toBe(404);
    expect((await (await signedInClient(app)).get(`/runs/${id}`)).statusCode).toBe(404);
  });

  it("IDOR: a user cannot read another user's run", async () => {
    const alice = await signedInClient(app);
    const bob = await signedInClient(app);
    const { id } = (await alice.post('/runs', runBody())).json();
    const res = await bob.get(`/runs/${id}`);
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('enforces the guest hourly quota per device', async () => {
    const device = guest();
    for (let i = 0; i < 10; i++) {
      const res = await device.post('/runs', runBody());
      expect(res.statusCode, res.body).toBe(202);
      await complete(res.json().id);
    }
    const over = await device.post('/runs', runBody());
    expect(over.statusCode).toBe(429);
    // The app explains it from code + reason (its own localized text), not the English message.
    expect(over.json().error).toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { reason: 'guest_hourly', limit: 10 },
    });
  });

  it('size errors carry a reason the app can explain', async () => {
    const c = await signedInClient(app);
    // Under the schema's character limit, over the 64 KB byte limit (2-byte characters).
    const big = await c.post('/runs', runBody('é'.repeat(33 * 1024)));
    expect(big.statusCode).toBe(413);
    expect(big.json().error).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      details: { reason: 'source' },
    });
    const input = await c.post('/runs', { ...runBody(), stdin: 'é'.repeat(513 * 1024) });
    expect(input.statusCode).toBe(413);
    expect(input.json().error.details).toEqual({ reason: 'stdin' });
  });

  it('a refused guest run does not use up the shared per-IP hourly quota', async () => {
    // Device A is out of its daily quota; it keeps trying from a shared IP (campus NAT).
    const a = guest();
    const guestKey = sha256(`${config.IP_HASH_SALT}:device:${a.headers['x-device-id']}`).slice(
      0,
      32,
    );
    const dayKey = `q:run:g:${guestKey}:${new Date().toISOString().slice(0, 10)}`;
    await deps.redis.set(dayKey, 50, 'EX', 120);
    for (let i = 0; i < 12; i++) {
      const res = await a.post('/runs', runBody());
      expect(res.statusCode).toBe(429);
      expect(res.json().error.message).toMatch(/Daily guest run limit/);
    }
    // Device B behind the same IP still gets the full hourly quota.
    const b = guest();
    b.headers['x-forwarded-for'] = a.headers['x-forwarded-for']!;
    for (let i = 0; i < 10; i++) {
      const res = await b.post('/runs', runBody());
      expect(res.statusCode, res.body).toBe(202);
      await complete(res.json().id);
    }
    expect((await b.post('/runs', runBody())).statusCode).toBe(429);
  });
});

describe('sweeper and polling', () => {
  it('fails runs that never got a result and releases their lock', async () => {
    const c = await signedInClient(app);
    const { id } = (await c.post('/runs', runBody())).json();
    const { stale } = await sweepRuns(deps.db, deps.redis, Date.now() + 3 * 60 * 1000);
    expect(stale).toBeGreaterThanOrEqual(1);
    expect((await c.get(`/runs/${id}`)).json()).toMatchObject({
      status: 'completed',
      outcome: 'internal_error',
    });
    expect((await c.post('/runs', runBody())).statusCode).toBe(202);
  });

  it('backs off polling 500 ms → 1 s → 2 s', () => {
    const t = Date.now();
    expect(pollAfter(new Date(t), t + 100)).toBe(500);
    expect(pollAfter(new Date(t), t + 3000)).toBe(1000);
    expect(pollAfter(new Date(t), t + 9000)).toBe(2000);
  });
});
