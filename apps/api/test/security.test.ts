import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/platform/config';
import { Client, ORIGIN, PASSWORD, setupApp, uniqueEmail } from './helpers';

/**
 * Launch gate (Blueprint §16): HSTS, CSP and secure cookie flags, checked with the production
 * config. The mailer is the in-memory one (injected), so the dummy Resend key is never used.
 */
const { app } = await setupApp({
  NODE_ENV: 'production',
  IP_HASH_SALT: 'test-production-salt-0123456789',
  RESEND_API_KEY: 're_test_dummy',
  RESULTS_WORKER: 'false',
  // Cloudflare Tunnel on the API host: the proxy connects from 127.0.0.1 (app.inject's address).
  TRUST_PROXY: '127.0.0.1',
});

describe('production security headers and cookie flags', () => {
  it('every API response carries HSTS, nosniff, frame and deny-all CSP headers', async () => {
    for (const url of ['/health', '/api/v1/languages', '/api/v1/me', '/api/v1/nope']) {
      const res = await app.inject({ method: 'GET', url });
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
    const c = new Client(app);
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
    const res = await app.inject({ method: 'GET', url: '/api/v1/docs' });
    expect(res.statusCode).toBe(404);
  });

  it('a client cannot dodge per-IP limits by writing its own X-Forwarded-For', async () => {
    // Signup allows 5 per minute per IP.
    const signup = (xff: string, remoteAddress = '127.0.0.1') =>
      app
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
    for (let i = 0; i < 6; i++) viaProxy.push(await signup(`198.51.100.${i}, 203.0.113.7`));
    expect(viaProxy).toEqual([202, 202, 202, 202, 202, 429]);
    // Another real client behind the same proxy is not affected.
    expect(await signup('198.51.100.1, 203.0.113.8')).toBe(202);

    // Straight to the origin (not via the proxy): X-Forwarded-For is not believed at all.
    const direct: number[] = [];
    for (let i = 0; i < 6; i++) direct.push(await signup(`198.51.100.${i}`, '192.0.2.50'));
    expect(direct).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('production refuses an insecure cookie, default secrets or a spoofable proxy setting', () => {
    const base = {
      NODE_ENV: 'production',
      IP_HASH_SALT: 'test-production-salt-0123456789',
      RESEND_API_KEY: 're_test_dummy',
    };
    expect(() => loadConfig(base)).not.toThrow();
    expect(loadConfig(base).COOKIE_SECURE).toBe(true);
    expect(() => loadConfig({ ...base, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ ...base, IP_HASH_SALT: undefined })).toThrow(/IP_HASH_SALT/);
    expect(() => loadConfig({ ...base, RESEND_API_KEY: undefined })).toThrow(/RESEND_API_KEY/);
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
