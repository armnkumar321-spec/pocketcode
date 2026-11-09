import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, inject } from 'vitest';
import { buildApp } from '../src/app';
import { syncLanguages } from '../src/modules/execution/languages';
import { loadConfig } from '../src/platform/config';
import type { ErrorReporter } from '../src/platform/errorReporter';
import { MemoryMailer } from '../src/platform/mailer';
import { createRuntime } from '../src/runtime';

export const ORIGIN = 'http://localhost:5173';

/**
 * A full app on the shared test containers. Each test file gets its own Redis key prefix so
 * rate limits, quotas and queues never leak between files.
 */
export async function setupApp(
  env: Record<string, string> = {},
  opts: { reporter?: ErrorReporter } = {},
) {
  const mailer = new MemoryMailer();
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: inject('databaseUrl'),
    REDIS_URL: inject('redisUrl'),
    QUEUE_PREFIX: `t${randomUUID().slice(0, 8)}`,
    APP_ORIGINS: ORIGIN,
    // Lets each test client present its own IP via X-Forwarded-For (per-IP limits stay testable).
    TRUST_PROXY: 'true',
    ...env,
  });
  const runtime = createRuntime(config, mailer);
  if (opts.reporter) runtime.deps.reporter = opts.reporter;
  await syncLanguages(runtime.deps.db);
  const app = await buildApp(runtime.deps, { logger: false });
  afterAll(async () => {
    await app.close();
    await runtime.close();
  });
  return { app, mailer, deps: runtime.deps, config };
}

const randomIp = () =>
  `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 254 + 1) | 0}`;

export const uniqueEmail = (tag = 'user') => `${tag}-${randomUUID().slice(0, 8)}@example.com`;
export const PASSWORD = 'correct horse battery staple';

/** A browser-like client: same-origin header, JSON bodies, and a cookie jar. */
export class Client {
  cookie: string | null = null;
  /** Each client is its own "device" with its own IP, unless a test overrides it. */
  headers: Record<string, string> = { 'x-forwarded-for': randomIp() };
  constructor(private readonly app: FastifyInstance) {}

  async request(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: unknown,
  ): Promise<LightMyRequestResponse> {
    const res = await this.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: {
        origin: ORIGIN,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...this.headers,
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });
    const set = res.cookies.find((c) => c.name === 'pc_session');
    if (set) this.cookie = set.value ? `pc_session=${set.value}` : null;
    return res;
  }
  get = (url: string) => this.request('GET', url);
  post = (url: string, body: unknown = {}) => this.request('POST', url, body);
  patch = (url: string, body: unknown) => this.request('PATCH', url, body);
  delete = (url: string) => this.request('DELETE', url);
}

/** Signs up and logs in a fresh user; returns its client. */
export async function signedInClient(app: FastifyInstance, email = uniqueEmail()): Promise<Client> {
  const c = new Client(app);
  const signup = await c.post('/auth/signup', { email, password: PASSWORD });
  if (signup.statusCode !== 202) throw new Error(`signup failed: ${signup.body}`);
  const login = await c.post('/auth/login', { email, password: PASSWORD });
  if (login.statusCode !== 200) throw new Error(`login failed: ${login.body}`);
  return c;
}

export const tokenFrom = (text: string) => {
  const m = /token=([^\s&]+)/.exec(text);
  if (!m) throw new Error('no token in mail');
  return decodeURIComponent(m[1]!);
};
