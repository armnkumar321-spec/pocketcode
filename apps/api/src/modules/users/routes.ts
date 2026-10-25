import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  meSchema,
  patchMeBody,
  patchPreferencesBody,
  preferencesSchema,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { requireUser } from '../../platform/session';
import { loadMe, loadPreferences, updateMe, updatePreferences } from './service';

export async function userRoutes(app: FastifyInstance, { db }: Deps) {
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
}
