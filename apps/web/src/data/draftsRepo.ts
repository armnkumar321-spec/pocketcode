import {
  MAX_EDITABLE_FILE_BYTES,
  getLanguage,
  isLanguageId,
  type LanguageId,
} from '@pocketcode/shared';
import { db as defaultDb, type DraftRecord, type PocketDB } from './db';
import type { DocStore, EditorDoc } from './docStore';
import { byteLength } from './filesRepo';
import type { Journal } from './journal';
import { fail, ok, type Result } from './results';

export const DRAFT_PREFIX = 'draft:';
const key = (problemSlug: string, languageId: LanguageId) => `${problemSlug}:${languageId}`;

/** Editor document id for a problem draft (the editor session routes it to this repo). */
export const draftDocId = (problemSlug: string, languageId: LanguageId) =>
  `${DRAFT_PREFIX}${key(problemSlug, languageId)}`;

export function parseDraftDocId(
  id: string,
): { problemSlug: string; languageId: LanguageId } | null {
  if (!id.startsWith(DRAFT_PREFIX)) return null;
  const rest = id.slice(DRAFT_PREFIX.length);
  const i = rest.lastIndexOf(':');
  const languageId = rest.slice(i + 1);
  return i > 0 && isLanguageId(languageId) ? { problemSlug: rest.slice(0, i), languageId } : null;
}

const fileNameFor = (languageId: LanguageId) =>
  languageId === 'java' ? 'Main.java' : `main.${getLanguage(languageId).fileExt}`;

function toDoc(id: string, d: DraftRecord): EditorDoc {
  return {
    id,
    name: fileNameFor(d.languageId),
    languageId: d.languageId,
    content: d.content,
    cursor: d.cursor ?? 0,
    scrollTop: d.scrollTop ?? 0,
    updatedAt: d.updatedAt,
  };
}

/** Problem-linked code per problem + language (Blueprint §14 local schema: drafts). */
export function createDraftsRepo(db: PocketDB = defaultDb) {
  const repo = {
    get(problemSlug: string, languageId: LanguageId): Promise<DraftRecord | undefined> {
      return db.drafts.get(key(problemSlug, languageId));
    },

    async save(problemSlug: string, languageId: LanguageId, content: string): Promise<void> {
      const existing = await db.drafts.get(key(problemSlug, languageId));
      await db.drafts.put({
        key: key(problemSlug, languageId),
        problemSlug,
        languageId,
        content,
        cursor: existing?.cursor ?? 0,
        scrollTop: existing?.scrollTop ?? 0,
        updatedAt: Date.now(),
      });
    },

    /** The language of the most recently edited draft for a problem (the Code tab reopens it). */
    async lastLanguage(problemSlug: string): Promise<LanguageId | null> {
      const rows = await db.drafts.filter((d) => d.problemSlug === problemSlug).toArray();
      rows.sort((a, b) => b.updatedAt - a.updatedAt);
      return rows[0]?.languageId ?? null;
    },

    /** DocStore view: a missing draft starts from the language template. */
    docs: {
      async get(id: string): Promise<EditorDoc | undefined> {
        const parsed = parseDraftDocId(id);
        if (!parsed) return undefined;
        const k = key(parsed.problemSlug, parsed.languageId);
        return db.transaction('rw', db.drafts, async () => {
          let d = await db.drafts.get(k);
          if (!d) {
            d = {
              key: k,
              ...parsed,
              content: getLanguage(parsed.languageId).template,
              cursor: 0,
              scrollTop: 0,
              updatedAt: Date.now(),
            };
            await db.drafts.add(d);
          }
          return toDoc(id, d);
        });
      },
      async saveContent(
        id: string,
        content: string,
        cursor: number,
        updatedAt = Date.now(),
      ): Promise<Result> {
        const parsed = parseDraftDocId(id);
        if (!parsed) return fail('missing');
        if (byteLength(content) > MAX_EDITABLE_FILE_BYTES) return fail('too_large');
        const n = await db.drafts.update(key(parsed.problemSlug, parsed.languageId), {
          content,
          cursor,
          updatedAt,
        });
        return n ? ok(undefined) : fail('missing');
      },
      async saveViewState(id: string, cursor: number, scrollTop: number): Promise<void> {
        const parsed = parseDraftDocId(id);
        if (parsed)
          await db.drafts.update(key(parsed.problemSlug, parsed.languageId), { cursor, scrollTop });
      },
    } satisfies DocStore,

    /** Applies journalled draft text newer than the stored draft (ADR 0001). */
    async recoverFromJournal(journal: Journal): Promise<number> {
      let recovered = 0;
      for (const entry of journal.entries()) {
        const parsed = parseDraftDocId(entry.fileId);
        if (!parsed) continue;
        const existing = await db.drafts.get(key(parsed.problemSlug, parsed.languageId));
        if (existing && entry.at <= existing.updatedAt) {
          journal.remove(entry.fileId);
          continue;
        }
        if (byteLength(entry.content) > MAX_EDITABLE_FILE_BYTES) continue;
        await db.drafts.put({
          key: key(parsed.problemSlug, parsed.languageId),
          ...parsed,
          content: entry.content,
          cursor: entry.cursor,
          scrollTop: existing?.scrollTop ?? 0,
          updatedAt: entry.at,
        });
        journal.remove(entry.fileId);
        recovered++;
      }
      return recovered;
    },
  };
  return repo;
}

export const draftsRepo = createDraftsRepo();
