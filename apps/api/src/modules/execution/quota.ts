import { RUN_QUOTAS } from '@pocketcode/shared';
import type { ErrorReason } from '@pocketcode/shared/api';
import type { Redis } from '../../platform/redis';
import { errors } from '../../platform/errors';

export type RunOwner =
  { kind: 'user'; userId: string } | { kind: 'guest'; guestKey: string; ipHash: string };

export const ownerKey = (o: RunOwner) => (o.kind === 'user' ? `u:${o.userId}` : `g:${o.guestKey}`);

const day = () => new Date().toISOString().slice(0, 10);
const hour = () => new Date().toISOString().slice(0, 13);

/** Increments a counter; throws QUOTA_EXCEEDED (and rolls the increment back) when over `limit`. */
async function take(
  redis: Redis,
  key: string,
  limit: number,
  ttlS: number,
  message: string,
  reason: ErrorReason,
) {
  const [[, count]] = (await redis.multi().incr(key).expire(key, ttlS, 'NX').exec()) as [
    [null, number],
    unknown,
  ];
  if (count > limit) {
    await redis.decr(key);
    throw errors.quota(message, { reason, limit });
  }
}

/** Blueprint §10: daily quotas (user 300, guest 50), guests also 10/hour per IP and per device. */
export async function takeRunQuota(redis: Redis, owner: RunOwner): Promise<void> {
  if (owner.kind === 'user') {
    await take(
      redis,
      `q:run:${ownerKey(owner)}:${day()}`,
      RUN_QUOTAS.userPerDay,
      90_000,
      'Daily run limit reached',
      'daily',
    );
    return;
  }
  const guestMessage = 'Guest run limit reached. Sign in for more runs.';
  const steps: [key: string, limit: number, ttlS: number, message: string, reason: ErrorReason][] =
    [
      [
        `q:run:gip:${owner.ipHash}:${hour()}`,
        RUN_QUOTAS.guestPerHour,
        3_700,
        guestMessage,
        'guest_hourly',
      ],
      [
        `q:run:${ownerKey(owner)}:${hour()}`,
        RUN_QUOTAS.guestPerHour,
        3_700,
        guestMessage,
        'guest_hourly',
      ],
      [
        `q:run:${ownerKey(owner)}:${day()}`,
        RUN_QUOTAS.guestPerDay,
        90_000,
        'Daily guest run limit reached. Sign in for more runs.',
        'guest_daily',
      ],
    ];
  // All or nothing: a refused run must not use up the shared per-IP quota (one blocked device on a
  // campus NAT would otherwise lock out every other guest behind it).
  const taken: string[] = [];
  try {
    for (const [key, limit, ttlS, message, reason] of steps) {
      await take(redis, key, limit, ttlS, message, reason);
      taken.push(key);
    }
  } catch (err) {
    for (const key of taken) await redis.decr(key);
    throw err;
  }
}

const LOCK_TTL_MS = 60_000;
const lockKey = (o: RunOwner) => `lock:run:${ownerKey(o)}`;

/** One run at a time per user/device (Blueprint §10). Released when the result lands. */
export async function acquireRunLock(
  redis: Redis,
  owner: RunOwner,
  executionId: string,
): Promise<void> {
  const ok = await redis.set(lockKey(owner), executionId, 'PX', LOCK_TTL_MS, 'NX');
  if (!ok) throw errors.quota('A run is already in progress', { reason: 'concurrent' });
}

/** Deletes the lock only if it still belongs to this execution. */
export async function releaseRunLock(
  redis: Redis,
  ownerKeyValue: string,
  executionId: string,
): Promise<void> {
  await redis.eval(
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
    1,
    `lock:run:${ownerKeyValue}`,
    executionId,
  );
}
