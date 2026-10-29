import type { Prefs } from '@pocketcode/shared';
import { db } from '../data/db';
import { draftsRepo } from '../data/draftsRepo';
import { filesRepo } from '../data/filesRepo';
import { journal } from '../data/journal';
import { prefsRepo } from '../data/prefsRepo';
import { projectsRepo } from '../data/projectsRepo';
import { isStandalone } from '../lib/media';
import { requestPersistentStorage } from '../lib/storage';
import { applyTheme } from '../lib/theme';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Everything that must happen before the first screen renders. */
export async function boot(): Promise<{ prefs: Prefs }> {
  await db.open(); // runs schema migrations
  // Text journalled while the last page was unloading goes into IndexedDB before anything opens.
  await filesRepo.recoverFromJournal(journal);
  await draftsRepo.recoverFromJournal(journal);
  const before = Date.now() - TOMBSTONE_TTL_MS;
  await Promise.all([filesRepo.purgeDeleted(before), projectsRepo.purgeDeleted(before)]);
  const prefs = await prefsRepo.get();
  applyTheme(prefs.editor.theme);
  document.documentElement.lang = prefs.locale;
  // Installed apps get persistent storage without asking again (Blueprint §14).
  if (isStandalone()) void requestPersistentStorage();
  return { prefs };
}
