import { useState } from 'react';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { db } from '../../data/db';
import { useLiveQuery } from '../../data/live';
import { syncControl } from '../../lib/syncControl';
import { Button } from '../../ui/Button';
import { ConflictBanner } from './ConflictBanner';

const STATUS = {
  off: 'sync.statusOff',
  syncing: 'sync.syncing',
  synced: 'sync.synced',
  offline: 'save.offline',
  error: 'sync.error',
} as const;

/** Settings → Account, signed in: sync status, Sync now, local projects to upload, conflicts. */
export function SyncSection() {
  const t = useT();
  const status = useUiStore((s) => s.syncStatus);
  const toast = useUiStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const localOnly = useLiveQuery(
    () => db.projects.filter((p) => p.ownerId === null && p.deletedAt === null).count(),
    [],
  );
  return (
    <div className="grid gap-2" data-testid="sync-section">
      <p className="text-sm" role="status" data-testid="sync-status">
        {t('sync.title')}: {t(STATUS[status])}
      </p>
      <ConflictBanner />
      {localOnly ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted">{t('sync.localOnly', { n: localOnly })}</p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const n = await syncControl.uploadLocal();
                toast({ message: t('sync.uploaded', { n }) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('sync.upload')}
          </Button>
        </div>
      ) : null}
      <div>
        <Button
          variant="secondary"
          disabled={status === 'syncing'}
          onClick={() => void syncControl.now()}
        >
          {t('sync.syncNow')}
        </Button>
      </div>
    </div>
  );
}
