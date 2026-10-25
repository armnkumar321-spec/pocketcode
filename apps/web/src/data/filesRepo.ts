import { MAX_EDITABLE_FILE_BYTES, getLanguage, type LanguageId } from '@pocketcode/shared';
import { db as defaultDb, type FileRecord, type PocketDB } from './db';
import type { Journal } from './journal';

export type SaveResult = { ok: true } | { ok: false; reason: 'too_large' | 'missing' };

const encoder = new TextEncoder();

export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

export function scratchFileId(languageId: LanguageId): string {
  return `scratch-${languageId}`;
}

export function createFilesRepo(db: PocketDB = defaultDb) {
  return {
    get(id: string): Promise<FileRecord | undefined> {
      return db.files.get(id);
    },

    /** Opens the scratch file for a language, creating it from the language template once. */
    async openScratch(languageId: LanguageId): Promise<FileRecord> {
      const id = scratchFileId(languageId);
      return db.transaction('rw', db.files, async () => {
        const existing = await db.files.get(id);
        if (existing) return existing;
        const lang = getLanguage(languageId);
        const now = Date.now();
        const file: FileRecord = {
          id,
          name: lang.id === 'java' ? 'Main.java' : `main.${lang.fileExt}`,
          languageId,
          content: lang.template,
          cursor: 0,
          createdAt: now,
          updatedAt: now,
        };
        await db.files.add(file);
        return file;
      });
    },

    async saveContent(
      id: string,
      content: string,
      cursor: number,
      updatedAt = Date.now(),
    ): Promise<SaveResult> {
      if (byteLength(content) > MAX_EDITABLE_FILE_BYTES) return { ok: false, reason: 'too_large' };
      const updated = await db.files.update(id, { content, cursor, updatedAt });
      return updated ? { ok: true } : { ok: false, reason: 'missing' };
    },

    /**
     * Applies crash-journal entries that are newer than the stored file, then drops them.
     * Entries that cannot be applied (file over the cap) are kept so no text is thrown away.
     */
    async recoverFromJournal(journal: Journal): Promise<number> {
      let recovered = 0;
      for (const entry of journal.entries()) {
        const file = await db.files.get(entry.fileId);
        if (!file) {
          journal.remove(entry.fileId);
          continue;
        }
        if (entry.at <= file.updatedAt) {
          journal.remove(entry.fileId);
          continue;
        }
        const res = await this.saveContent(entry.fileId, entry.content, entry.cursor, entry.at);
        if (res.ok) {
          journal.remove(entry.fileId);
          recovered++;
        }
      }
      return recovered;
    },
  };
}

export type FilesRepo = ReturnType<typeof createFilesRepo>;
export const filesRepo = createFilesRepo();
