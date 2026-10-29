import { useT } from '../app/prefs';
import { useUiStore } from '../app/uiStore';
import type { MessageKey } from '../i18n';
import { useOnline } from '../lib/useOnline';

const LABELS: Record<ReturnType<typeof useUiStore.getState>['saveStatus'], MessageKey> = {
  idle: 'save.saved',
  saved: 'save.saved',
  dirty: 'save.saving',
  saving: 'save.saving',
  error: 'save.error',
  too_large: 'save.tooLarge',
};

const SYNC_LABELS = {
  syncing: 'sync.syncing',
  synced: 'sync.synced',
  error: 'sync.error',
} as const satisfies Partial<
  Record<ReturnType<typeof useUiStore.getState>['syncStatus'], MessageKey>
>;

/** Saving… / Saved on device / errors, then Syncing… / Synced / Sync error, plus Offline (§14). */
export function SaveIndicator({ prefix }: { prefix?: string }) {
  const t = useT();
  const status = useUiStore((s) => s.saveStatus);
  const sync = useUiStore((s) => s.syncStatus);
  const saved = status === 'idle' || status === 'saved';
  const syncLabel =
    saved && sync in SYNC_LABELS ? SYNC_LABELS[sync as keyof typeof SYNC_LABELS] : null;
  const online = useOnline();
  const bad = status === 'error' || status === 'too_large' || (saved && sync === 'error');
  return (
    <p
      className={`truncate text-xs ${bad ? 'text-danger' : 'text-muted'}`}
      role="status"
      data-testid="save-status"
    >
      {prefix ? `${prefix} · ` : ''}
      {t(LABELS[status])}
      {syncLabel ? ` · ${t(syncLabel)}` : null}
      {online ? null : ` · ${t('save.offline')}`}
    </p>
  );
}
