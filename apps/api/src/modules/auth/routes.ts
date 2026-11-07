import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  acceptedSchema,
  errorResponseSchema,
  forgotBody,
  loginBody,
  meSchema,
  resetBody,
  signupBody,
  tokenBody,
} from '@pocketcode/shared/api';
import type { Deps } from '../../deps';
import { audit } from '../../platform/audit';
import { clearSessionCookie, requireUser, startSession } from '../../platform/session';
import { loadMe } from '../users/service';
import { createAuthService } from './service';

const perIp = (max: number, timeWindow: string) => ({ rateLimit: { max, timeWindow } });

export async function authRoutes(app: FastifyInstance, deps: Deps) {
  const auth = createAuthService(deps);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const errorResponses = {
    400: errorResponseSchema,
    401: errorResponseSchema,
    429: errorResponseSchema,
  };

  r.post(
    '/auth/signup',
    {
      config: perIp(5, '1 minute'),
      schema: {
        tags: ['auth'],
        body: signupBody,
        response: { 202: acceptedSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      await auth.signup(request.body, request.log);
      return reply.status(202).send({ status: 'accepted' });
    },
  );

  r.post(
    '/auth/login',
    {
      config: perIp(10, '1 minute'),
      schema: { tags: ['auth'], body: loginBody, response: { 200: meSchema, ...errorResponses } },
    },
    async (request, reply) => {
      const { userId } = await auth.login(request.body);
      await startSession(deps.db, deps.config, request, reply, userId);
      await audit(deps.db, { userId, action: 'login', ipHash: request.ipHash });
      return loadMe(deps.db, userId);
    },
  );

  r.post(
    '/auth/logout',
    { schema: { tags: ['auth'], response: { 204: z.null(), 401: errorResponseSchema } } },
    async (request, reply) => {
      requireUser(request);
      if (request.sessionId) await auth.endSession(request.sessionId);
      clearSessionCookie(reply, deps.config);
      return reply.status(204).send(null);
    },
  );

  r.post(
    '/auth/verify-email',
    {
      config: perIp(20, '1 minute'),
      schema: { tags: ['auth'], body: tokenBody, response: { 204: z.null(), ...errorResponses } },
    },
    async (request, reply) => {
      const userId = await auth.verifyEmail(request.body.token);
      await audit(deps.db, { userId, action: 'email_verified', ipHash: request.ipHash });
      return reply.status(204).send(null);
    },
  );

  r.post(
    '/auth/password/forgot',
    {
      config: perIp(5, '1 minute'),
      schema: {
        tags: ['auth'],
        body: forgotBody,
        response: { 202: acceptedSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      await auth.forgotPassword(request.body.email, request.log);
      return reply.status(202).send({ status: 'accepted' });
    },
  );

  r.post(
    '/auth/password/reset',
    {
      config: perIp(10, '1 minute'),
      schema: { tags: ['auth'], body: resetBody, response: { 204: z.null(), ...errorResponses } },
    },
    async (request, reply) => {
      const userId = await auth.resetPassword(request.body.token, request.body.password);
      clearSessionCookie(reply, deps.config);
      await audit(deps.db, { userId, action: 'password_reset', ipHash: request.ipHash });
      return reply.status(204).send(null);
    },
  );
}
