import type { FastifyBaseLogger } from 'fastify';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Deps } from '../../deps';
import { authTokens, sessions, userPreferences, users } from '../../db/schema';
import { newId, newToken, sha256 } from '../../platform/crypto';
import { AppError, errors } from '../../platform/errors';
import type { Mail } from '../../platform/mailer';
import { hashPassword, isBreachedPassword, verifyPassword } from './passwords';

const VERIFY_TTL_MS = 60 * 60 * 1000;
/** Blueprint §15: reset tokens are single use with a 30 min expiry. */
const RESET_TTL_MS = 30 * 60 * 1000;
const LOGIN_FAILS_PER_ACCOUNT = 10;
const LOGIN_FAIL_WINDOW_S = 15 * 60;

type AuthDeps = Pick<Deps, 'db' | 'redis' | 'mailer' | 'config'>;

export function createAuthService({ db, redis, mailer, config }: AuthDeps) {
  const issueToken = async (userId: string, type: 'verify' | 'reset', ttlMs: number) => {
    const token = newToken();
    await db.insert(authTokens).values({
      id: newId(),
      userId,
      type,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + ttlMs),
    });
    return token;
  };

  /** Marks a live token used and returns its user; throws INVALID_TOKEN otherwise. */
  const consumeToken = async (token: string, type: 'verify' | 'reset') => {
    const [row] = await db
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(authTokens.tokenHash, sha256(token)),
          eq(authTokens.type, type),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, new Date()),
        ),
      )
      .returning({ userId: authTokens.userId });
    if (!row) throw new AppError(400, 'INVALID_TOKEN', 'This link is invalid or has expired');
    return row.userId;
  };

  /**
   * Signup and forgot-password mail is best effort: the account or token already exists, and a
   * mail outage must not turn into a 500 (which would also differ between new and existing
   * emails). The user can ask again later. The error is logged without the address.
   */
  const sendQuietly = async (mail: Mail, log?: FastifyBaseLogger) => {
    try {
      await mailer.send(mail);
    } catch (err) {
      log?.error({ err, subject: mail.subject }, 'mail send failed');
    }
  };

  const checkPassword = async (password: string) => {
    if (config.HIBP_ENABLED && (await isBreachedPassword(password))) {
      throw errors.validation('This password appeared in a data breach. Choose another.', [
        { path: '/password', message: 'breached' },
      ]);
    }
  };

  const link = (path: string, token: string) =>
    `${config.PUBLIC_APP_URL}${path}?token=${encodeURIComponent(token)}`;

  return {
    /**
     * Same response whether or not the email exists (no account enumeration). An existing
     * account gets a "you already have an account" mail instead of a second sign-up.
     */
    async signup(
      input: { email: string; password: string; displayName?: string | undefined },
      log?: FastifyBaseLogger,
    ) {
      await checkPassword(input.password);
      const passwordHash = await hashPassword(input.password);
      const id = newId();
      const inserted = await db
        .insert(users)
        .values({ id, email: input.email, passwordHash, displayName: input.displayName ?? null })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });
      if (inserted.length === 0) {
        await sendQuietly(
          {
            to: input.email,
            subject: 'You already have a PocketCode account',
            text: `Someone tried to sign up with this email. If it was you, sign in or reset your password:\n${config.PUBLIC_APP_URL}/forgot`,
          },
          log,
        );
        return;
      }
      await db.insert(userPreferences).values({ userId: id });
      const token = await issueToken(id, 'verify', VERIFY_TTL_MS);
      await sendQuietly(
        {
          to: input.email,
          subject: 'Verify your PocketCode email',
          text: `Confirm your email to finish setting up PocketCode:\n${link('/verify', token)}\n\nThis link expires in 1 hour.`,
        },
        log,
      );
    },

    /** Generic failure for unknown email and wrong password alike; per-account throttle. */
    async login(input: { email: string; password: string }): Promise<{ userId: string }> {
      const failKey = `login:fail:${sha256(input.email)}`;
      const fails = Number((await redis.get(failKey)) ?? 0);
      if (fails >= LOGIN_FAILS_PER_ACCOUNT)
        throw errors.rateLimited('Too many attempts. Try again in 15 minutes.', 'lockout');
      const [user] = await db
        .select({ id: users.id, passwordHash: users.passwordHash })
        .from(users)
        .where(and(eq(users.email, input.email), isNull(users.deletedAt)))
        .limit(1);
      const ok = await verifyPassword(user?.passwordHash ?? null, input.password);
      if (!user || !ok) {
        await redis.multi().incr(failKey).expire(failKey, LOGIN_FAIL_WINDOW_S).exec();
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
      }
      await redis.del(failKey);
      return { userId: user.id };
    },

    async verifyEmail(token: string): Promise<string> {
      const userId = await consumeToken(token, 'verify');
      await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
      return userId;
    },

    /** Always "accepted", whether or not the email exists. */
    async forgotPassword(email: string, log?: FastifyBaseLogger) {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), isNull(users.deletedAt)))
        .limit(1);
      if (!user) return;
      const token = await issueToken(user.id, 'reset', RESET_TTL_MS);
      await sendQuietly(
        {
          to: email,
          subject: 'Reset your PocketCode password',
          text: `Set a new password:\n${link('/reset', token)}\n\nThis link expires in 30 minutes. If you didn't ask for this, ignore this email.`,
        },
        log,
      );
    },

    /** Sets the password and revokes every session (Blueprint §15). */
    async resetPassword(token: string, password: string): Promise<string> {
      await checkPassword(password);
      const userId = await consumeToken(token, 'reset');
      const passwordHash = await hashPassword(password);
      await db.transaction(async (tx) => {
        await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
        await tx.delete(sessions).where(eq(sessions.userId, userId));
      });
      return userId;
    },

    async endSession(sessionId: string) {
      await db.delete(sessions).where(eq(sessions.id, sessionId));
    },
  };
}
