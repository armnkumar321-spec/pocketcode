import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SYNC } from '@pocketcode/shared';
import {
  errorResponseSchema,
  pullQuery,
  pullResponse,
  pushBody,
  pushResponse,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { requireUser } from '../../platform/session';
import { pull, push } from './service';

/** Blueprint §9/§14: batched offline sync for the signed-in user's projects and files. */
export async function syncRoutes(app: FastifyInstance, { db }: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/sync/pull',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        tags: ['sync'],
        querystring: pullQuery,
        response: { 200: pullResponse, 401: errorResponseSchema },
      },
    },
    async (request) => pull(db, requireUser(request).id, request.query.since),
  );

  r.post(
    '/sync/push',
    {
      bodyLimit: SYNC.pushBodyLimitBytes,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['sync'],
        body: pushBody,
        response: { 200: pushResponse, 400: errorResponseSchema, 401: errorResponseSchema },
      },
    },
    async (request) => push(db, requireUser(request).id, request.body),
  );
}
