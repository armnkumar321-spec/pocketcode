import { useState } from 'react';
import { useT } from '../../app/prefs';
import { db } from '../../data/db';
import { useLiveQuery } from '../../data/live';
import { ConflictSheet } from './ConflictSheet';

/** "Conflict — needs review" (Blueprint §14 status); opens the conflict sheet. */
export function ConflictBanner({ projectId }: { projectId?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const count = useLiveQuery(
    () =>
      projectId ? db.conflicts.where('projectId').equals(projectId).count() : db.conflicts.count(),
    [projectId],
  );
  if (!count) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center gap-2 bg-danger/10 px-4 text-left text-sm font-medium text-danger"
        data-testid="conflict-banner"
      >
        <span aria-hidden>⚠</span>
        {t('sync.conflicts')}
        {count > 1 ? ` (${count})` : ''}
      </button>
      <ConflictSheet projectId={projectId} open={open} onOpenChange={setOpen} />
    </>
  );
}
