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
  };
}

export const metaRepo = createMetaRepo();
