// Loads the request.cookies / reply.setCookie type augmentation (the plugin is registered in app.ts).
import type {} from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { sessions, users } from '../db/schema';
import type { Config } from './config';
import { hashIp, newToken, sha256 } from './crypto';
import { errors } from './errors';

export const SESSION_COOKIE = 'pc_session';
/** Sliding expiry is refreshed at most this often, to keep reads cheap. */
const TOUCH_EVERY_MS = 60 * 60 * 1000;

export interface SessionUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
    sessionId: string | null;
    ipHash: string;
  }
}

/** Server-side sessions over httpOnly cookies (Blueprint §15); no JWTs. */
export function registerSessions(app: FastifyInstance, db: Db, config: Config): void {
  const ttlMs = config.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);
  app.decorateRequest('ipHash', '');

  app.addHook('onRequest', async (request, reply) => {
    request.ipHash = hashIp(request.clientIp, config.IP_HASH_SALT);
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const id = sha256(token);
    const [row] = await db
      .select({
        id: sessions.id,
        lastSeenAt: sessions.lastSeenAt,
        userId: users.id,
        email: users.email,
        role: users.role,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date()), isNull(users.deletedAt)))
      .limit(1);
    if (!row) {
      clearSessionCookie(reply, config);
      return;
    }
    request.sessionId = row.id;
    request.user = {
      id: row.userId,
      email: row.email,
      role: row.role,
      emailVerified: !!row.emailVerifiedAt,
    };
    if (Date.now() - row.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      const expiresAt = new Date(Date.now() + ttlMs);
      await db
        .update(sessions)
        .set({ lastSeenAt: new Date(), expiresAt })
        .where(eq(sessions.id, id));
      setSessionCookie(reply, config, token, expiresAt);
    }
  });
}

export async function startSession(
  db: Db,
  config: Config,
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    expiresAt,
    userAgent: request.headers['user-agent']?.slice(0, 256) ?? null,
    ipHash: request.ipHash,
  });
  setSessionCookie(reply, config, token, expiresAt);
}

export function setSessionCookie(
  reply: FastifyReply,
  config: Config,
  token: string,
  expiresAt: Date,
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: Config): void {
  reply.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
  });
}

export function requireUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw errors.unauthenticated();
  return request.user;
}
