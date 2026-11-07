// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { CLIENT_IP_HEADER, EDGE_SECRET_HEADER, proxyToApi, type EdgeEnv } from './proxy';

const env: EdgeEnv = {
  API_ORIGIN: 'https://origin.example.test',
  EDGE_PROXY_SECRET: 'edge-secret-0123456789abcdef0123456789',
};

function browserRequest(path: string, init: RequestInit & { ip?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.ip !== null) headers.set('cf-connecting-ip', init.ip ?? '203.0.113.5');
  return new Request(`https://app.example.test${path}`, { ...init, headers });
}

describe('Pages /api proxy', () => {
  it('forwards path and query to the API with the edge secret and the visitor IP', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const res = await proxyToApi(
      browserRequest('/api/v1/problems?q=sum&tags=math', {
        headers: {
          origin: 'https://app.example.test',
          cookie: 'pc_session=abc',
          // A browser trying to pick its own address or forge the secret.
          [CLIENT_IP_HEADER]: '1.2.3.4',
          [EDGE_SECRET_HEADER]: 'guess',
        },
      }),
      env,
      fetchImpl,
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://origin.example.test/api/v1/problems?q=sum&tags=math');
    const h = new Headers(init.headers);
    expect(h.get(EDGE_SECRET_HEADER)).toBe(env.EDGE_PROXY_SECRET);
    expect(h.get(CLIENT_IP_HEADER)).toBe('203.0.113.5');
    expect(h.get('origin')).toBe('https://app.example.test');
    expect(h.get('cookie')).toBe('pc_session=abc');
    expect(h.get('host')).toBeNull();
    expect(init.redirect).toBe('manual');
    expect(init.body).toBeNull();
  });

  it('passes bodies up and status, Set-Cookie and JSON back unchanged', async () => {
    const fetchImpl = vi.fn(
      async (_url: string, init?: RequestInit) =>
        new Response(new TextDecoder().decode(init!.body as ArrayBuffer), {
          status: 201,
          headers: {
            'set-cookie': 'pc_session=xyz; HttpOnly; Secure',
            'content-type': 'application/json',
          },
        }),
    );
    const res = await proxyToApi(
      browserRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"email":"a@b.c"}',
      }),
      env,
      fetchImpl as unknown as typeof fetch,
    );
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toBe('pc_session=xyz; HttpOnly; Secure');
    expect(await res.text()).toBe('{"email":"a@b.c"}');
  });

  it('refuses requests it cannot attribute, and reports an unreachable API as JSON', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('connect failed');
    });
    expect(
      (await proxyToApi(browserRequest('/api/v1/me', { ip: null }), env, fetchImpl)).status,
    ).toBe(400);
    expect(
      (await proxyToApi(browserRequest('/api/v1/me'), { ...env, EDGE_PROXY_SECRET: '' }, fetchImpl))
        .status,
    ).toBe(500);
    expect((await proxyToApi(browserRequest('/not-api'), env, fetchImpl)).status).toBe(404);
    const down = await proxyToApi(browserRequest('/api/v1/me'), env, fetchImpl);
    expect(down.status).toBe(502);
    expect(await down.json()).toMatchObject({ error: { code: 'INTERNAL' } });
  });
});
