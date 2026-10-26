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

export function createMetaRepo(db: PocketDB = defaultDb) {
  return {
    async getLastOpened(): Promise<LastOpened | null> {
      const v = (await db.meta.get('lastOpened'))?.value;
      return isLastOpened(v) ? v : null;
    },
    async setLastOpened(value: LastOpened): Promise<void> {
      await db.meta.put({ key: 'lastOpened', value });
    },
    /** A random id for this device, created once (guest run quotas, Blueprint §9). */
    async getDeviceId(): Promise<string> {
      return db.transaction('rw', db.meta, async () => {
        const v = (await db.meta.get('deviceId'))?.value;
        if (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)) return v;
        const id = crypto.randomUUID();
        await db.meta.put({ key: 'deviceId', value: id });
        return id;
      });
    },
  };
}

export const metaRepo = createMetaRepo();
