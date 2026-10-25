import { parsePrefs, type EditorPrefs, type Prefs } from '@pocketcode/shared';
import { db as defaultDb, type PocketDB } from './db';

export interface PrefsPatch {
  editor?: Partial<EditorPrefs>;
  locale?: Prefs['locale'];
}

export function createPrefsRepo(db: PocketDB = defaultDb) {
  return {
    /** Always a complete, valid Prefs object (defaults fill anything missing or invalid). */
    async get(): Promise<Prefs> {
      return parsePrefs((await db.prefs.get('local'))?.value);
    },

    async update(patch: PrefsPatch): Promise<Prefs> {
      return db.transaction('rw', db.prefs, async () => {
        const current = parsePrefs((await db.prefs.get('local'))?.value);
        const next = parsePrefs({
          ...current,
          ...(patch.locale ? { locale: patch.locale } : {}),
          editor: { ...current.editor, ...patch.editor },
        });
        await db.prefs.put({ id: 'local', value: next, updatedAt: Date.now() });
        return next;
      });
    },
  };
}

export const prefsRepo = createPrefsRepo();
