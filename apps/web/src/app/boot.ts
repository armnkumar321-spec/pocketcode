import { SYNC, type Prefs } from '@pocketcode/shared';
import { db } from '../data/db';
import { draftsRepo } from '../data/draftsRepo';
import { filesRepo } from '../data/filesRepo';
import { journal } from '../data/journal';
import { prefsRepo } from '../data/prefsRepo';
import { projectsRepo } from '../data/projectsRepo';
import { isStandalone } from '../lib/media';
import { syncControl } from '../lib/syncControl';
import { requestPersistentStorage } from '../lib/storage';
import { applyTheme } from '../lib/theme';

/** Everything that must happen before the first screen renders. */
export async function boot(): Promise<{ prefs: Prefs }> {
  await db.open(); // runs schema migrations
  // Text journalled while the last page was unloading goes into IndexedDB before anything opens.
  await filesRepo.recoverFromJournal(journal);
  await draftsRepo.recoverFromJournal(journal);
  const before = Date.now() - SYNC.tombstoneTtlMs;
  await Promise.all([filesRepo.purgeDeleted(before), projectsRepo.purgeDeleted(before)]);
  const prefs = await prefsRepo.get();
  applyTheme(prefs.editor.theme);
  document.documentElement.lang = prefs.locale;
  // Installed apps get persistent storage without asking again (Blueprint §14).
  if (isStandalone()) void requestPersistentStorage();
  // Sync is off the critical path: it loads after first paint and only runs when signed in.
  setTimeout(() => void syncControl.start(), 0);
  return { prefs };
}
