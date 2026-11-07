import { isIP } from 'node:net';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config';
import { safeEqual, sha256 } from './crypto';
import { errors } from './errors';

/**
 * The client address used for per-IP rate limits, guest quotas and hashed audit IPs.
 *
 * In production the browser talks to the Cloudflare Pages Function at /api (same origin), which
 * forwards to this API with two headers (ADR 0003):
 * - `x-pocketcode-edge`: the shared EDGE_PROXY_SECRET, proving the request came through our edge;
 * - `x-pocketcode-client-ip`: the visitor address Cloudflare saw (CF-Connecting-IP).
 * The function drops any copies of these headers sent by the browser.
 *
 * With EDGE_PROXY_SECRET set, /api requests without the right secret are refused, so nobody can
 * reach the origin directly and pick their own address. /health and /ready stay open.
 * Without it (dev, tests), the address is Fastify's `request.ip` (see TRUST_PROXY).
 */
export const EDGE_SECRET_HEADER = 'x-pocketcode-edge';
export const CLIENT_IP_HEADER = 'x-pocketcode-client-ip';

declare module 'fastify' {
  interface FastifyRequest {
    clientIp: string;
  }
}

export function registerClientIp(app: FastifyInstance, config: Config, apiPrefix: string): void {
  app.decorateRequest('clientIp', '');
  // Compare digests so the comparison is constant-time whatever the header length.
  const secretDigest = config.EDGE_PROXY_SECRET ? sha256(config.EDGE_PROXY_SECRET) : null;

  app.addHook('onRequest', async (request) => {
    request.clientIp = request.ip;
    if (!secretDigest) return;
    const given = request.headers[EDGE_SECRET_HEADER];
    if (typeof given === 'string' && safeEqual(sha256(given), secretDigest)) {
      const ip = request.headers[CLIENT_IP_HEADER];
      if (typeof ip === 'string' && isIP(ip.trim())) request.clientIp = ip.trim();
      return;
    }
    if (request.url.startsWith(`${apiPrefix}/`)) throw errors.forbidden('Use the app');
  });
}
