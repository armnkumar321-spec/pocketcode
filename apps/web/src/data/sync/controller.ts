import { liveQuery, type Subscription } from 'dexie';
import { SYNC } from '@pocketcode/shared';
import { useUiStore } from '../../app/uiStore';
import { translate } from '../../i18n';
import { notifyRemoteChange } from '../../lib/syncHooks';
import { ApiError, api } from '../api';
import { db } from '../db';
import { metaRepo } from '../metaRepo';
import { prefsRepo } from '../prefsRepo';
import { conflictsRepo } from './conflicts';
import { createSyncEngine } from './engine';

/**
 * When to sync (Blueprint §14): app start, back online, page shown/hidden, every 60 s while
 * visible, and 5 s after edits settle; exponential backoff on failure. Loaded lazily via
 * lib/syncControl, so none of this is in the shell bundle.
 */
const engine = createSyncEngine({ db, api, notify: notifyRemoteChange });
const setStatus = useUiStore.getState().setSyncStatus;

let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let due = Infinity;
let failures = 0;
let running: Promise<void> | null = null;
let again = false;
let dirtySub: Subscription | null = null;

/** `reset` restarts the countdown (debounce); otherwise an earlier pending run wins. */
function schedule(ms: number, reset = false) {
  const at = Date.now() + ms;
  if (timer !== null && !reset && due <= at) return;
  if (timer !== null) clearTimeout(timer);
  due = at;
  timer = setTimeout(() => {
    timer = null;
    due = Infinity;
    void syncNow();
  }, ms);
}

export function syncNow(): Promise<void> {
  if (!userId) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const user: string | null = userId;
      if (!user) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }
      setStatus('syncing');
      try {
        const report = await engine.syncOnce(user);
        failures = 0;
        if (userId === user) setStatus(report.rejected > 0 ? 'error' : 'synced');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await stop();
          return;
        }
        failures++;
        setStatus(err instanceof ApiError && err.code === 'NETWORK' ? 'offline' : 'error');
        schedule(Math.min(SYNC.settleMs * 2 ** failures, SYNC.backoffMaxMs));
        return;
      }
    } while (again && userId);
    if (document.visibilityState === 'visible') schedule(SYNC.intervalMs);
  })().finally(() => {
    running = null;
  });
  return running;
}

const onOnline = () => void syncNow();
// Hidden: push what is pending while we still can. Shown: catch up.
const onVisibility = () => void syncNow();

/** Every save bumps a dirty row's localVersion, so this sum moves on each edit. */
function watchEdits() {
  let last = -1;
  dirtySub = liveQuery(async () => {
    const [files, projects] = await Promise.all([
      db.files.where('dirty').equals(1).toArray(),
      db.projects.where('dirty').equals(1).toArray(),
    ]);
    return [...files, ...projects].reduce((sum, r) => sum + r.localVersion, 0);
  }).subscribe({
    next: (sum) => {
      if (sum > last && last !== -1) schedule(SYNC.settleMs, true);
      last = sum;
    },
  });
}

async function offerUpload(user: string) {
  const local = await engine.localOnly();
  const key = `uploadAsked:${user}`;
  if (local.length === 0 || (await db.meta.get(key))) return;
  await db.meta.put({ key, value: Date.now() });
  const { locale } = await prefsRepo.get();
  useUiStore.getState().toast({
    message: translate(locale, 'sync.uploadPrompt', { n: local.length }),
    durationMs: 15_000,
    action: { label: translate(locale, 'sync.upload'), run: () => void uploadLocal() },
  });
}

/** Signed in? Then sync this device with that account. Signed out or unreachable: stay off. */
export async function start(): Promise<void> {
  let me;
  try {
    me = await api.me();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) await stop();
    else window.addEventListener('online', () => void start(), { once: true });
    return;
  }
  if (userId === me.id) {
    void syncNow();
    return;
  }
  userId = me.id;
  failures = 0;
  await metaRepo.setAccountId(me.id);
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisibility);
  dirtySub?.unsubscribe();
  watchEdits();
  void offerUpload(me.id);
  void syncNow();
}

/** Signed out: local data stays on the device; nothing syncs until someone signs in. */
export async function stop(): Promise<void> {
  userId = null;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  due = Infinity;
  dirtySub?.unsubscribe();
  dirtySub = null;
  window.removeEventListener('online', onOnline);
  document.removeEventListener('visibilitychange', onVisibility);
  await metaRepo.setAccountId(null);
  setStatus('off');
}

/** After the account is deleted on the server: stop, then drop its copies from this device. */
export async function forgetAccount(): Promise<void> {
  const id = userId ?? (await metaRepo.getAccountId());
  await stop();
  if (id) await engine.forgetAccount(id);
}

export async function uploadLocal(): Promise<number> {
  if (!userId) return 0;
  const n = await engine.uploadLocal(userId);
  void syncNow();
  return n;
}

export const localOnlyCount = async () => (await engine.localOnly()).length;

type Resolution = 'keepMine' | 'keepTheirs' | 'keepBoth';
export async function resolveConflict(fileId: string, how: Resolution): Promise<void> {
  const changed = await conflictsRepo[how](fileId);
  await notifyRemoteChange(changed);
  void syncNow();
}
