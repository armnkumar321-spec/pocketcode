import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  accountExportSchema,
  deleteAccountBody,
  errorResponseSchema,
  meSchema,
  patchMeBody,
  patchPreferencesBody,
  preferencesSchema,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { audit } from '../../platform/audit';
import { clearSessionCookie, requireUser } from '../../platform/session';
import {
  deleteAccount,
  exportAccount,
  loadMe,
  loadPreferences,
  updateMe,
  updatePreferences,
} from './service';

export async function userRoutes(app: FastifyInstance, { db, config }: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const unauth = { 401: errorResponseSchema };

  r.get(
    '/me',
    { schema: { tags: ['users'], response: { 200: meSchema, ...unauth } } },
    async (request) => loadMe(db, requireUser(request).id),
  );

  r.patch(
    '/me',
    {
      schema: {
        tags: ['users'],
        body: patchMeBody,
        response: { 200: meSchema, 400: errorResponseSchema, ...unauth },
      },
    },
    async (request) => updateMe(db, requireUser(request).id, request.body),
  );

  r.get(
    '/me/preferences',
    { schema: { tags: ['users'], response: { 200: preferencesSchema, ...unauth } } },
    async (request) => loadPreferences(db, requireUser(request).id),
  );

  r.patch(
    '/me/preferences',
    {
      schema: {
        tags: ['users'],
        body: patchPreferencesBody,
        response: { 200: preferencesSchema, 400: errorResponseSchema, ...unauth },
      },
    },
    async (request) => updatePreferences(db, requireUser(request).id, request.body),
  );

  r.get(
    '/me/export',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
      schema: {
        tags: ['users'],
        response: { 200: accountExportSchema, 429: errorResponseSchema, ...unauth },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      const day = new Date().toISOString().slice(0, 10);
      reply.header('content-disposition', `attachment; filename="pocketcode-export-${day}.json"`);
      reply.header('cache-control', 'no-store');
      return exportAccount(db, user.id);
    },
  );

  r.delete(
    '/me',
    {
      config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
      schema: {
        tags: ['users'],
        body: deleteAccountBody,
        response: { 204: z.null(), 400: errorResponseSchema, 429: errorResponseSchema, ...unauth },
      },
    },
    async (request, reply) => {
      const user = requireUser(request);
      await deleteAccount(db, user.id, request.body.password);
      await audit(db, {
        userId: null,
        action: 'account_deleted',
        target: user.id,
        ipHash: request.ipHash,
      });
      clearSessionCookie(reply, config);
      return reply.status(204).send(null);
    },
  );
}
