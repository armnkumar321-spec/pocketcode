import { v4 as uuidv4 } from 'uuid';
import { db as defaultDb, type PocketDB } from './db';

export interface LastOpened {
  projectId: string;
  fileId: string | null;
}

function isLastOpened(v: unknown): v is LastOpened {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.projectId === 'string' && (o.fileId === null || typeof o.fileId === 'string');
}

/** The signed-in account that new projects belong to (set by the sync engine), or null. */
export async function readAccountId(db: PocketDB): Promise<string | null> {
  const v = (await db.meta.get('account'))?.value;
  return typeof v === 'string' ? v : null;
}

export function createMetaRepo(db: PocketDB = defaultDb) {
  return {
    async getLastOpened(): Promise<LastOpened | null> {
      const v = (await db.meta.get('lastOpened'))?.value;
      return isLastOpened(v) ? v : null;
    },
    async setLastOpened(value: LastOpened): Promise<void> {
      await db.meta.put({ key: 'lastOpened', value });
    },
    getAccountId: () => readAccountId(db),
    async setAccountId(userId: string | null): Promise<void> {
      if (userId) await db.meta.put({ key: 'account', value: userId });
      else await db.meta.delete('account');
    },
    /** A random id for this device, created once (guest run quotas, Blueprint §9). */
    async getDeviceId(): Promise<string> {
      return db.transaction('rw', db.meta, async () => {
        const v = (await db.meta.get('deviceId'))?.value;
        if (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)) return v;
        // Not crypto.randomUUID(): it exists only in secure contexts, and plain-http LAN dev
        // (testing on a phone) is not one. uuid uses crypto.getRandomValues, available everywhere.
        const id = uuidv4();
        await db.meta.put({ key: 'deviceId', value: id });
        return id;
      });
    },
  };
}

export const metaRepo = createMetaRepo();
