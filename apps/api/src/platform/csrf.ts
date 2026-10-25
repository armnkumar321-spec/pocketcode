import type { FastifyInstance } from 'fastify';
import { AppError } from './errors';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF (Blueprint §15): SameSite=Lax cookies + JSON-only bodies + an Origin check on every
 * mutation. Browsers always send Origin on non-GET requests, so a missing one is rejected too.
 * JSON-only is enforced by registering no other body parsers (see app.ts).
 */
export function registerCsrfGuard(app: FastifyInstance, allowedOrigins: readonly string[]): void {
  const allowed = new Set(allowedOrigins);
  app.addHook('onRequest', async (request) => {
    if (!MUTATING.has(request.method)) return;
    const origin = request.headers.origin;
    if (!origin || !allowed.has(origin)) {
      throw new AppError(403, 'CSRF_REJECTED', 'Cross-site request rejected');
    }
  });
}
