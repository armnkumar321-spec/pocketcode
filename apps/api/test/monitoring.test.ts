import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { ErrorContext } from '../src/platform/errorReporter';
import { loadConfig } from '../src/platform/config';
import { buildApp } from '../src/app';
import { executionFailure } from '../src/modules/execution/resultsWorker';
import { serializeError } from '../src/platform/errorRedaction';
import { createErrorReporter, noopReporter } from '../src/platform/errorReporter';
import { Client, setupApp } from './helpers';

const captured: { error: unknown; context: ErrorContext | undefined }[] = [];
const { app, deps } = await setupApp(
  {},
  {
    reporter: {
      capture: (error, context) => void captured.push({ error, context }),
      flush: async () => {},
    },
  },
);

describe('error reporting', () => {
  it('reports unexpected 500s with the route pattern and request id, not the URL', async () => {
    captured.length = 0;
    const select = deps.db.select.bind(deps.db);
    deps.db.select = (() => {
      throw new Error('database went away');
    }) as unknown as typeof deps.db.select;
    try {
      const res = await new Client(app).get('/languages?token=secret');
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
    } finally {
      deps.db.select = select;
    }
    expect(captured).toHaveLength(1);
    expect((captured[0]!.error as Error).message).toBe('database went away');
    expect(captured[0]!.context).toMatchObject({ route: '/api/v1/languages', method: 'GET' });
    expect(captured[0]!.context!.requestId).toBeTruthy();
    expect(JSON.stringify(captured[0]!.context)).not.toContain('secret');
  });

  it('does not report client errors (4xx)', async () => {
    captured.length = 0;
    const c = new Client(app);
    expect((await c.get('/me')).statusCode).toBe(401);
    expect((await c.get('/nope')).statusCode).toBe(404);
    expect((await c.post('/auth/login', { email: 'x' })).statusCode).toBe(400);
    expect(captured).toEqual([]);
  });

  it('is a no-op without SENTRY_DSN, and rejects a malformed DSN', async () => {
    expect(await createErrorReporter(loadConfig({}))).toBe(noopReporter);
    expect(() => loadConfig({ SENTRY_DSN: 'not a url' })).toThrow();
  });

  it('the real Sentry client sends a scrubbed event: no body, cookie, query, email or IP', async () => {
    // Built at runtime so they never appear in this file's source lines, which Sentry attaches
    // as context around stack frames.
    const secret = (name: string) => [name, 'secret', 'x9'].join('-');
    const email = ['someone', 'example.com'].join('@');
    const ip = ['203', '0', '113', '99'].join('.');
    const received: string[] = [];
    const ingest = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks);
        received.push(
          (req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw).toString('utf8'),
        );
        res.writeHead(200).end('{}');
      });
    });
    await new Promise<void>((r) => ingest.listen(0, '127.0.0.1', r));
    const port = (ingest.address() as { port: number }).port;
    const reporter = await createErrorReporter(
      loadConfig({ SENTRY_DSN: `http://publickey@127.0.0.1:${port}/42`, RELEASE: 'test-sha' }),
    );
    const { app: reporting, deps: d } = await setupApp({}, { reporter });
    const select = d.db.select.bind(d.db);
    d.db.select = (() => {
      throw new Error('boom');
    }) as unknown as typeof d.db.select;
    try {
      const res = await reporting.inject({
        method: 'POST',
        url: `/api/v1/runs?token=${secret('query')}`,
        headers: {
          origin: 'http://localhost:5173',
          'content-type': 'application/json',
          cookie: `pc_session=${secret('cookie')}`,
          'x-forwarded-for': ip,
          'x-device-id': '0190c7e2-0000-4000-8000-000000000001',
        },
        payload: JSON.stringify({
          languageId: 'python3',
          files: [{ name: 'main.py', content: `print("${secret('source')}")` }],
          entry: 'main.py',
          stdin: email,
        }),
      });
      expect(res.statusCode).toBe(500);
    } finally {
      d.db.select = select;
    }
    await reporter.flush(5000);
    ingest.close();
    const all = received.join('\n');
    for (const leak of [secret('source'), secret('cookie'), secret('query'), email, ip])
      expect(all, leak).not.toContain(leak);
    // Exactly one event: our handler's capture, no second copy from auto-instrumentation.
    expect(all.match(/"value":"boom"/g)).toHaveLength(1);
  });

  it('turns execution-tier failures from the exec VM into reports (ids only)', () => {
    const at = new Date().toISOString();
    const base = {
      stdout: 'user output',
      stderr: '',
      compileOutput: '',
      exitCode: null,
      timeMs: 0,
      memoryKb: 0,
      truncated: false,
    };
    expect(
      executionFailure({
        type: 'completed',
        executionId: 'e1',
        provider: 'judge0',
        at,
        result: { ...base, outcome: 'internal_error' },
      }),
    ).toEqual({
      message: 'Run ended in internal_error',
      context: { task: 'exec-run', id: 'e1', provider: 'judge0' },
    });
    expect(
      executionFailure({
        type: 'completed',
        executionId: 'e2',
        provider: 'judge0',
        at,
        result: { ...base, outcome: 'time_limit' },
      }),
    ).toBeNull();
    expect(
      executionFailure({
        type: 'submission-completed',
        submissionId: 's1',
        provider: 'judge0',
        at,
        outcome: { verdict: 'IE', compileOutput: '', results: [] },
      }),
    ).toMatchObject({ context: { task: 'exec-submission', id: 's1' } });
    expect(
      executionFailure({ type: 'started', executionId: 'e3', provider: 'judge0', at }),
    ).toBeNull();
  });
});

describe('database errors never put user data in logs or reports', () => {
  // The shape drizzle-orm and postgres.js produce for a failed insert.
  function failedInsert(secret: string) {
    const pg = Object.assign(new Error('duplicate key value violates unique constraint "x"'), {
      code: '23505',
      detail: `Key (content)=(${secret}) already exists.`,
      where: `row ${secret}`,
    });
    const err = new Error(
      `Failed query: insert into "files" ("content") values ($1)\nparams: ${secret}`,
      {
        cause: pg,
      },
    );
    return Object.assign(err, {
      query: 'insert into "files" ("content") values ($1)',
      params: [secret],
    });
  }

  it('the log serializer keeps SQL, code and stack but drops params, detail and where', () => {
    const secret = ['int main(){', 'leak', '}'].join('');
    const out = serializeError(failedInsert(secret)) as Record<string, unknown>;
    const text = JSON.stringify(out);
    expect(text).not.toContain('leak');
    expect(out.message).toBe(
      'Failed query: insert into "files" ("content") values ($1)\nparams: [redacted]',
    );
    expect(out.query).toBe('insert into "files" ("content") values ($1)');
    expect((out.cause as Record<string, unknown>).code).toBe('23505');
    expect(String(out.stack)).toContain('monitoring.test.ts');
  });

  it('a 500 caused by a database error is logged and reported without the values', async () => {
    const lines: string[] = [];
    const secretValue = ['print("', 'leak2', '")'].join('');
    const captured: unknown[] = [];
    const { app: logged, deps: d } = await setupApp(
      { LOG_LEVEL: 'error' },
      { reporter: { capture: (e) => void captured.push(e), flush: async () => {} } },
    );
    // A second app instance with a capturing log stream on the same deps.
    const withLogs = await buildApp(d, {
      logger: { stream: { write: (l: string) => void lines.push(l) } },
    });
    const select = d.db.select.bind(d.db);
    d.db.select = (() => {
      throw failedInsert(secretValue);
    }) as unknown as typeof d.db.select;
    try {
      expect((await new Client(withLogs).get('/languages')).statusCode).toBe(500);
    } finally {
      d.db.select = select;
      await withLogs.close();
    }
    expect(lines.join('')).toContain('params: [redacted]');
    expect(lines.join('')).not.toContain('leak2');
    expect(captured).toHaveLength(1);
    void logged;
  });
});
