import { db as defaultDb, type FileRecord, type PocketDB } from './db';

export function createTabsRepo(db: PocketDB = defaultDb) {
  return {
    /** Open files of a project in tab order (tabs whose file is gone are skipped). */
    async openFiles(projectId: string): Promise<FileRecord[]> {
      const tabs = await db.tabs.where('projectId').equals(projectId).sortBy('order');
      const files = await db.files.bulkGet(tabs.map((t) => t.fileId));
      return files.filter((f): f is FileRecord => !!f && f.deletedAt === null);
    },

    /** The most recently active live tab of a project. */
    async activeFileId(projectId: string): Promise<string | null> {
      const tabs = await db.tabs.where('projectId').equals(projectId).toArray();
      const files = await db.files.bulkGet(tabs.map((t) => t.fileId));
      const live = tabs.filter((_, i) => files[i] && files[i]!.deletedAt === null);
      live.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
      return live[0]?.fileId ?? null;
    },

    /** Opens (or re-activates) a tab. New tabs go to the end. */
    async open(projectId: string, fileId: string): Promise<void> {
      await db.transaction('rw', db.tabs, async () => {
        const tabs = await db.tabs.where('projectId').equals(projectId).toArray();
        // Strictly newer than every other tab, even within the same millisecond.
        const lastActiveAt = Math.max(Date.now(), ...tabs.map((t) => t.lastActiveAt + 1));
        if (tabs.some((t) => t.fileId === fileId)) {
          await db.tabs.update(fileId, { lastActiveAt });
          return;
        }
        const order = tabs.reduce((max, t) => Math.max(max, t.order), -1) + 1;
        await db.tabs.add({ fileId, projectId, order, lastActiveAt });
      });
    },

    /** Closes a tab and returns the file id that should become active (the neighbour), if any. */
    async close(fileId: string): Promise<string | null> {
      return db.transaction('rw', db.tabs, db.files, async () => {
        const tab = await db.tabs.get(fileId);
        if (!tab) return null;
        const ordered = await db.tabs.where('projectId').equals(tab.projectId).sortBy('order');
        const i = ordered.findIndex((t) => t.fileId === fileId);
        await db.tabs.delete(fileId);
        const rest = ordered.filter((t) => t.fileId !== fileId);
        const next = rest[Math.min(i, rest.length - 1)];
        return next?.fileId ?? null;
      });
    },
  };
}

export type TabsRepo = ReturnType<typeof createTabsRepo>;
export const tabsRepo = createTabsRepo();
