/**
 * Same-origin /api proxy for Cloudflare Pages (ADR 0003). Runs as a Pages Function
 * (functions/api/[[path]].ts), so the browser only ever talks to the app's own origin: cookies stay
 * first-party and SameSite=Lax, there is no CORS, and the CSP keeps connect-src 'self'.
 *
 * It forwards to API_ORIGIN (the Cloudflare Tunnel hostname of the API VM) and adds:
 * - x-pocketcode-edge: EDGE_PROXY_SECRET, so the API can refuse anything that skipped this proxy;
 * - x-pocketcode-client-ip: the visitor address Cloudflare saw (CF-Connecting-IP), used for per-IP
 *   limits. Copies of both headers sent by the browser are dropped first.
 *
 * Kept free of Workers-only types so it can be unit tested in Node.
 */
export interface EdgeEnv {
  API_ORIGIN: string;
  EDGE_PROXY_SECRET: string;
}

export const EDGE_SECRET_HEADER = 'x-pocketcode-edge';
export const CLIENT_IP_HEADER = 'x-pocketcode-client-ip';

/** Hop-by-hop or edge-specific headers that must not be passed on to the origin. */
const DROP = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length'];

const errorResponse = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function proxyToApi(
  request: Request,
  env: EdgeEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!env.API_ORIGIN || !env.EDGE_PROXY_SECRET)
    return errorResponse(500, 'INTERNAL', 'The API proxy is not configured');
  const clientIp = request.headers.get('cf-connecting-ip');
  if (!clientIp) return errorResponse(400, 'FORBIDDEN', 'Missing client address');

  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return errorResponse(404, 'NOT_FOUND', 'Not found');
  const target = new URL(url.pathname + url.search, env.API_ORIGIN);

  const headers = new Headers(request.headers);
  for (const h of [...DROP, EDGE_SECRET_HEADER, CLIENT_IP_HEADER]) headers.delete(h);
  headers.set(EDGE_SECRET_HEADER, env.EDGE_PROXY_SECRET);
  headers.set(CLIENT_IP_HEADER, clientIp);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream: Response;
  try {
    upstream = await fetchImpl(target.toString(), {
      method: request.method,
      headers,
      // Bodies are small (the API caps them at a few MB), so buffering is fine and portable.
      body: hasBody ? await request.arrayBuffer() : null,
      redirect: 'manual',
    });
  } catch {
    return errorResponse(502, 'INTERNAL', 'The server could not be reached. Try again.');
  }
  // Re-wrap so headers are mutable and Set-Cookie passes through unchanged.
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
}
