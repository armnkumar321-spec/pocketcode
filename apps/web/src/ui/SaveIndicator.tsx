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

/** Saving… / Saved on device / errors, plus Offline (Blueprint §6; Synced arrives with Stage 4). */
export function SaveIndicator({ prefix }: { prefix?: string }) {
  const t = useT();
  const status = useUiStore((s) => s.saveStatus);
  const online = useOnline();
  const bad = status === 'error' || status === 'too_large';
  return (
    <p
      className={`truncate text-xs ${bad ? 'text-danger' : 'text-muted'}`}
      role="status"
      data-testid="save-status"
    >
      {prefix ? `${prefix} · ` : ''}
      {t(LABELS[status])}
      {online ? null : ` · ${t('save.offline')}`}
    </p>
  );
}
