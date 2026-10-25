import type { Db } from '../db/client';
import { auditEvents } from '../db/schema';
import { newId } from './crypto';

/** Security-relevant actions only (Blueprint §8). Ids and hashes, never content or emails. */
export async function audit(
  db: Db,
  event: { userId: string | null; action: string; target?: string; ipHash?: string },
): Promise<void> {
  await db.insert(auditEvents).values({
    id: newId(),
    userId: event.userId,
    action: event.action,
    target: event.target ?? null,
    ipHash: event.ipHash ?? null,
  });
}
