import type { LanguageId } from '@pocketcode/shared';
import { db as defaultDb, type DraftRecord, type PocketDB } from './db';

const key = (problemSlug: string, languageId: LanguageId) => `${problemSlug}:${languageId}`;

/** Problem-linked code per problem + language. Used by the Stage 4 problem pages. */
export function createDraftsRepo(db: PocketDB = defaultDb) {
  return {
    get(problemSlug: string, languageId: LanguageId): Promise<DraftRecord | undefined> {
      return db.drafts.get(key(problemSlug, languageId));
    },
    async save(problemSlug: string, languageId: LanguageId, content: string): Promise<void> {
      await db.drafts.put({
        key: key(problemSlug, languageId),
        problemSlug,
        languageId,
        content,
        updatedAt: Date.now(),
      });
    },
  };
}

export const draftsRepo = createDraftsRepo();
