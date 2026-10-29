import { useState } from 'react';
import { Drawer } from 'vaul';
import { useT } from '../../app/prefs';
import { db, type ConflictRecord } from '../../data/db';
import { useLiveQuery } from '../../data/live';
import { conflictName } from '../../data/sync/conflicts';
import { lineDiff } from '../../lib/lineDiff';
import { syncControl } from '../../lib/syncControl';
import { Button } from '../../ui/Button';

/**
 * Blueprint §14 conflict sheet: this device's copy against the other device's, as a line diff,
 * with Keep mine / Keep theirs / Keep both. Keep both is the default (primary) answer.
 */
export function ConflictSheet({
  projectId,
  open,
  onOpenChange,
}: {
  /** Only this project's conflicts; all of them when omitted. */
  projectId?: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const conflicts = useLiveQuery(
    () =>
      projectId
        ? db.conflicts.where('projectId').equals(projectId).toArray()
        : db.conflicts.toArray(),
    [projectId],
  );
  const first = conflicts?.[0];
  return (
    <Drawer.Root open={open && !!first} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-2xl flex-col rounded-t-[var(--radius-sheet)] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] text-fg outline-none"
          data-testid="conflict-sheet"
        >
          <Drawer.Handle className="mx-auto my-2 !h-1.5 !w-10 shrink-0 rounded-full !bg-line" />
          <Drawer.Title className="px-4 text-lg font-semibold">{t('conflict.title')}</Drawer.Title>
          {first ? (
            <ConflictBody
              key={first.fileId}
              conflict={first}
              more={(conflicts?.length ?? 1) - 1}
              onDone={() => (conflicts?.length ?? 0) <= 1 && onOpenChange(false)}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function ConflictBody({
  conflict,
  more,
  onDone,
}: {
  conflict: ConflictRecord;
  more: number;
  onDone: () => void;
}) {
  const t = useT();
  const mine = useLiveQuery(() => db.files.get(conflict.fileId), [conflict.fileId]);
  const [busy, setBusy] = useState(false);
  if (!mine) return null;

  const mineDeleted = mine.deletedAt !== null;
  const theirs = conflict.theirs;
  const diff = mineDeleted || theirs.deleted ? undefined : lineDiff(mine.content, theirs.content);
  const resolve = async (how: 'keepMine' | 'keepTheirs' | 'keepBoth') => {
    setBusy(true);
    try {
      await syncControl.resolve(conflict.fileId, how);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-4" data-vaul-no-drag>
      <p className="text-sm">{t('conflict.body', { name: mine.name })}</p>
      {mineDeleted ? <p className="text-sm text-muted">{t('conflict.deletedMine')}</p> : null}
      {theirs.deleted ? <p className="text-sm text-muted">{t('conflict.deletedTheirs')}</p> : null}
      {diff ? (
        <div className="overflow-x-auto rounded-lg bg-surface-2 p-2" data-testid="conflict-diff">
          <p className="mb-1 flex gap-3 text-xs text-muted">
            <span>
              <span aria-hidden className="text-danger">
                −{' '}
              </span>
              {t('conflict.mine')}
            </span>
            <span>
              <span aria-hidden className="text-ok">
                +{' '}
              </span>
              {t('conflict.theirs')}
            </span>
          </p>
          <pre className="font-mono text-xs leading-5">
            {diff.map((line, i) => (
              <div
                key={i}
                className={
                  line.kind === 'mine'
                    ? 'bg-danger/10 text-danger'
                    : line.kind === 'theirs'
                      ? 'bg-ok/10 text-ok'
                      : 'text-muted'
                }
              >
                {line.kind === 'mine' ? '− ' : line.kind === 'theirs' ? '+ ' : '  '}
                {line.text || ' '}
              </div>
            ))}
          </pre>
        </div>
      ) : diff === null ? (
        <p className="text-sm text-muted">{t('conflict.tooLarge')}</p>
      ) : null}
      {!mineDeleted && !theirs.deleted ? (
        <p className="text-xs text-muted">
          {t('conflict.bothHint', { name: conflictName(mine.name, new Set([mine.name])) })}
        </p>
      ) : null}
      {more > 0 ? <p className="text-xs text-muted">{t('conflict.more', { n: more })}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void resolve('keepMine')}>
          {t('conflict.keepMine')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void resolve('keepTheirs')}>
          {t('conflict.keepTheirs')}
        </Button>
        <Button disabled={busy} onClick={() => void resolve('keepBoth')} autoFocus>
          {t('conflict.keepBoth')}
        </Button>
      </div>
    </div>
  );
}
