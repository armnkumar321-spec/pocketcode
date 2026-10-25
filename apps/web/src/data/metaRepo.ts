import { isLanguageId, type LanguageId } from '@pocketcode/shared';
import { db as defaultDb, type PocketDB } from './db';

export function createMetaRepo(db: PocketDB = defaultDb) {
  return {
    async getLastLanguage(): Promise<LanguageId | null> {
      const row = await db.meta.get('lastLanguage');
      return isLanguageId(row?.value) ? row.value : null;
    },
    async setLastLanguage(languageId: LanguageId): Promise<void> {
      await db.meta.put({ key: 'lastLanguage', value: languageId });
    },
    async getWordWrap(): Promise<boolean | null> {
      const row = await db.meta.get('wordWrap');
      return typeof row?.value === 'boolean' ? row.value : null;
    },
    async setWordWrap(wordWrap: boolean): Promise<void> {
      await db.meta.put({ key: 'wordWrap', value: wordWrap });
    },
  };
}

export const metaRepo = createMetaRepo();
