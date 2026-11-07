import { describe, expect, it } from 'vitest';
import { CLIENT_IP_HEADER, EDGE_SECRET_HEADER } from '../src/platform/clientIp';
import { proxyToApi } from '../../web/edge/proxy';
import { loadConfig } from '../src/platform/config';
import { Client, ORIGIN, PASSWORD, setupApp, uniqueEmail } from './helpers';

const EDGE_SECRET = 'test-edge-secret-0123456789abcdef0123';

/** A browser behind the Pages Function: the function adds the edge secret and the visitor IP. */
function edgeClient(ip = '203.0.113.10') {
  const c = new Client(app);
  c.headers = { [EDGE_SECRET_HEADER]: EDGE_SECRET, [CLIENT_IP_HEADER]: ip };
  return c;
}

/**
 * Launch gate (Blueprint §16): HSTS, CSP and secure cookie flags, checked with the production
 * config. The mailer is the in-memory one (injected), so the dummy Resend key is never used.
 */
const { app } = await setupApp({
  NODE_ENV: 'production',
  IP_HASH_SALT: 'test-production-salt-0123456789',
  RESEND_API_KEY: 're_test_dummy',
  RESULTS_WORKER: 'false',
  EDGE_PROXY_SECRET: EDGE_SECRET,
  // No proxy hop to trust: the edge function passes the visitor IP in its own header.
  TRUST_PROXY: 'false',
});

describe('production security headers and cookie flags', () => {
  it('every API response carries HSTS, nosniff, frame and deny-all CSP headers', async () => {
    for (const url of ['/health', '/api/v1/languages', '/api/v1/me', '/api/v1/nope']) {
      const res = await app.inject({
        method: 'GET',
        url,
        headers: { [EDGE_SECRET_HEADER]: EDGE_SECRET },
      });
      const h = res.headers;
      expect(h['strict-transport-security'], url).toBe('max-age=63072000; includeSubDomains');
      expect(h['x-content-type-options'], url).toBe('nosniff');
      expect(h['x-frame-options'], url).toBe('SAMEORIGIN');
      expect(h['content-security-policy'], url).toBe(
        "default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'",
      );
      expect(h['x-powered-by'], url).toBeUndefined();
    }
  });

  it('the session cookie is HttpOnly, Secure, SameSite=Lax, path /, and cleared the same way', async () => {
    const c = edgeClient();
    const email = uniqueEmail('sec');
    expect((await c.post('/auth/signup', { email, password: PASSWORD })).statusCode).toBe(202);
    const login = await c.post('/auth/login', { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const raw = String(login.headers['set-cookie']);
    expect(raw).toMatch(/^pc_session=[^;]+;/);
    expect(raw).toMatch(/; HttpOnly/);
    expect(raw).toMatch(/; Secure/);
    expect(raw).toMatch(/; SameSite=Lax/);
    expect(raw).toMatch(/; Path=\//);
    expect(raw).not.toMatch(/; Domain=/i);

    const logout = await c.post('/auth/logout');
    expect(logout.statusCode).toBeLessThan(300);
    const cleared = String(logout.headers['set-cookie']);
    expect(cleared).toMatch(/^pc_session=;/);
    expect(cleared).toMatch(/; HttpOnly/);
    expect(cleared).toMatch(/; Secure/);
  });

  it('the API docs are not served in production', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/docs',
      headers: { [EDGE_SECRET_HEADER]: EDGE_SECRET },
    });
    expect(res.statusCode).toBe(404);
  });

  it('the origin refuses /api requests that did not come through the edge', async () => {
    for (const headers of [{}, { [EDGE_SECRET_HEADER]: 'wrong-secret-0123456789abcdef0123456' }]) {
      const res = await app.inject({ method: 'GET', url: '/api/v1/languages', headers });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
    // Health checks stay open for the uptime monitor.
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });

  it('per-IP limits key on the visitor IP from the edge, not on headers the client writes', async () => {
    // Signup allows 5 per minute per IP. X-Forwarded-For is ignored (TRUST_PROXY=false).
    const signup = (c: Client, xff: string) => {
      c.headers['x-forwarded-for'] = xff;
      return c.post('/auth/signup', { email: uniqueEmail('edge'), password: PASSWORD });
    };
    const visitor = edgeClient('203.0.113.7');
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await signup(visitor, `198.51.100.${i}`)).statusCode);
    expect(codes).toEqual([202, 202, 202, 202, 202, 429]);
    // Another visitor is not affected.
    expect((await signup(edgeClient('203.0.113.8'), '198.51.100.1')).statusCode).toBe(202);
  });

  it('end to end through the Pages proxy: sign-in cookie, session, and visitor-keyed limits', async () => {
    const server = await setupApp({
      NODE_ENV: 'production',
      IP_HASH_SALT: 'test-production-salt-0123456789',
      RESEND_API_KEY: 're_test_dummy',
      RESULTS_WORKER: 'false',
      EDGE_PROXY_SECRET: EDGE_SECRET,
      TRUST_PROXY: 'false',
    });
    const address = await server.app.listen({ host: '127.0.0.1', port: 0 });
    const env = { API_ORIGIN: address, EDGE_PROXY_SECRET: EDGE_SECRET };
    const browser = (path: string, ip: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('cf-connecting-ip', ip);
      headers.set('origin', ORIGIN);
      // A browser trying to choose its own address: the proxy must drop this.
      headers.set(CLIENT_IP_HEADER, '1.1.1.1');
      return proxyToApi(new Request(`https://app.example.test${path}`, { ...init, headers }), env);
    };
    const post = (path: string, ip: string, body: unknown, cookie?: string) =>
      browser(path, ip, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      });

    const email = uniqueEmail('edge-e2e');
    expect(
      (await post('/api/v1/auth/signup', '198.51.100.20', { email, password: PASSWORD })).status,
    ).toBe(202);
    const login = await post('/api/v1/auth/login', '198.51.100.20', { email, password: PASSWORD });
    expect(login.status).toBe(200);
    const setCookie = login.headers.get('set-cookie')!;
    expect(setCookie).toMatch(/^pc_session=[^;]+;.*HttpOnly.*Secure/);
    const cookie = setCookie.split(';')[0]!;
    const me = await browser('/api/v1/me', '198.51.100.20', { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(((await me.json()) as { email: string }).email).toBe(email);

    // Limits key on CF-Connecting-IP: 5 signups from one visitor, then 429; another visitor is fine.
    const codes: number[] = [];
    for (let i = 0; i < 6; i++)
      codes.push(
        (
          await post('/api/v1/auth/signup', '198.51.100.21', {
            email: uniqueEmail('e'),
            password: PASSWORD,
          })
        ).status,
      );
    expect(codes).toEqual([202, 202, 202, 202, 202, 429]);
    expect(
      (
        await post('/api/v1/auth/signup', '198.51.100.22', {
          email: uniqueEmail('e'),
          password: PASSWORD,
        })
      ).status,
    ).toBe(202);
  });

  it('TRUST_PROXY: forwarded addresses are believed only from the listed proxy', async () => {
    const { app: proxied } = await setupApp({ TRUST_PROXY: '127.0.0.1' });
    const signup = (xff: string, remoteAddress: string) =>
      proxied
        .inject({
          method: 'POST',
          url: '/api/v1/auth/signup',
          remoteAddress,
          headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': xff },
          payload: JSON.stringify({ email: uniqueEmail('xff'), password: PASSWORD }),
        })
        .then((r) => r.statusCode);
    // Through the proxy: it appends the real client last; what the client wrote before is ignored.
    const viaProxy: number[] = [];
    for (let i = 0; i < 6; i++)
      viaProxy.push(await signup(`198.51.100.${i}, 203.0.113.7`, '127.0.0.1'));
    expect(viaProxy).toEqual([202, 202, 202, 202, 202, 429]);
    // Straight to the origin: X-Forwarded-For is not believed at all.
    const direct: number[] = [];
    for (let i = 0; i < 6; i++) direct.push(await signup(`198.51.100.${i}`, '192.0.2.50'));
    expect(direct).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('production refuses an insecure cookie, default secrets or a spoofable proxy setting', () => {
    const base = {
      NODE_ENV: 'production',
      IP_HASH_SALT: 'test-production-salt-0123456789',
      RESEND_API_KEY: 're_test_dummy',
      EDGE_PROXY_SECRET: EDGE_SECRET,
    };
    expect(() => loadConfig(base)).not.toThrow();
    expect(loadConfig(base).COOKIE_SECURE).toBe(true);
    expect(() => loadConfig({ ...base, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ ...base, IP_HASH_SALT: undefined })).toThrow(/IP_HASH_SALT/);
    expect(() => loadConfig({ ...base, RESEND_API_KEY: undefined })).toThrow(/RESEND_API_KEY/);
    expect(() => loadConfig({ ...base, EDGE_PROXY_SECRET: undefined })).toThrow(/EDGE_PROXY/);
    expect(() => loadConfig({ ...base, EDGE_PROXY_SECRET: 'short' })).toThrow();
    expect(() => loadConfig({ ...base, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
    expect(() => loadConfig({ ...base, TRUST_PROXY: '1' })).toThrow(/hop counts/);
    expect(loadConfig({ ...base, TRUST_PROXY: '127.0.0.1' }).TRUST_PROXY).toEqual(['127.0.0.1']);
    expect(loadConfig({ ...base, TRUST_PROXY: '10.0.0.0/8, 172.16.0.0/12' }).TRUST_PROXY).toEqual([
      '10.0.0.0/8',
      '172.16.0.0/12',
    ]);
    expect(loadConfig({}).TRUST_PROXY).toBe(false);
  });
});
