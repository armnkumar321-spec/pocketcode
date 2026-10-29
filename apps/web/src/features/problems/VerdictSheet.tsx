import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Drawer } from 'vaul';
import { RUN_POLL_MS, type LanguageId } from '@pocketcode/shared';
import type { SubmissionVerdict } from '@pocketcode/shared/api';
import { useT } from '../../app/prefs';
import { api } from '../../data/api';
import { queryClient, queryKeys } from '../../data/queryClient';
import type { MessageKey } from '../../i18n';
import { Button } from '../../ui/Button';

const DONE = (v: SubmissionVerdict) => v !== 'queued' && v !== 'running';
const VERDICT_CLASS: Partial<Record<SubmissionVerdict, string>> = {
  AC: 'text-ok',
  queued: 'text-muted',
  running: 'text-muted',
};

/**
 * Submission result (Blueprint §11): verdict banner, passed x/y, time/memory, and for a failed
 * *sample* the input, expected and actual output. Hidden failures say only that they are hidden.
 * Polls with the server's backoff until judged.
 */
export function VerdictSheet({
  id,
  slug,
  onClose,
  onRestore,
}: {
  id: string | null;
  slug: string;
  onClose: () => void;
  /** Present when opened from history: offers "Restore to editor". */
  onRestore?: (source: string, languageId: LanguageId) => void;
}) {
  const t = useT();
  const q = useQuery({
    queryKey: queryKeys.submission(id ?? ''),
    queryFn: () => api.submission(id!),
    enabled: id !== null,
    refetchInterval: (query) => {
      const d = query.state.data;
      return d && DONE(d.verdict) ? false : (d?.pollAfterMs ?? RUN_POLL_MS[0]);
    },
  });
  const s = q.data;

  // Once judged, refresh everything that shows status (list badges, progress, history).
  const refreshed = useRef<string | null>(null);
  useEffect(() => {
    if (!s || !DONE(s.verdict) || refreshed.current === s.id) return;
    refreshed.current = s.id;
    void queryClient.invalidateQueries({ queryKey: queryKeys.problem(slug) });
    void queryClient.invalidateQueries({ queryKey: ['problems'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.progress });
    void queryClient.invalidateQueries({ queryKey: queryKeys.submissions(slug) });
  }, [s, slug]);

  const failed = s?.firstFailed;
  return (
    <Drawer.Root open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-2xl flex-col rounded-t-[var(--radius-sheet)] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] text-fg outline-none"
          data-testid="verdict-sheet"
        >
          <Drawer.Handle className="mx-auto my-2 !h-1.5 !w-10 shrink-0 rounded-full !bg-line" />
          <Drawer.Title className="sr-only">{t('verdict.title')}</Drawer.Title>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-4" data-vaul-no-drag>
            {!s ? (
              <p className="text-sm text-muted">{t('verdict.queued')}</p>
            ) : (
              <>
                <div role="status" aria-live="polite">
                  <p
                    className={`text-xl font-bold ${VERDICT_CLASS[s.verdict] ?? 'text-danger'}`}
                    data-testid="verdict"
                  >
                    {t(`verdict.${s.verdict}` as MessageKey)}
                    {failed ? (
                      <span className="ml-2 text-base font-medium text-muted">
                        {t(failed.isSample ? 'verdict.onSample' : 'verdict.onTest', {
                          n: failed.ordinal,
                        })}
                      </span>
                    ) : null}
                  </p>
                  {DONE(s.verdict) && s.verdict !== 'CE' ? (
                    <>
                      <p className="mt-1 text-sm" data-testid="verdict-passed">
                        {t('verdict.passed', { passed: s.passed, total: s.total })}
                      </p>
                      <div
                        className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
                        aria-hidden
                      >
                        <div
                          className={s.verdict === 'AC' ? 'h-full bg-ok' : 'h-full bg-danger'}
                          style={{ width: `${s.total ? (100 * s.passed) / s.total : 0}%` }}
                        />
                      </div>
                      {s.maxTimeMs !== null ? (
                        <p className="mt-1 text-xs text-muted">
                          {t('verdict.stats', {
                            time: s.maxTimeMs,
                            memory: Math.round((s.maxMemoryKb ?? 0) / 1024),
                          })}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </div>

                {s.verdict === 'CE' && s.compileOutput ? (
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-3 font-mono text-xs text-danger">
                    {s.compileOutput}
                  </pre>
                ) : null}

                {failed && !failed.isSample ? (
                  <p className="text-sm text-muted">{t('verdict.hidden')}</p>
                ) : null}
                {failed?.isSample && failed.input !== null ? (
                  <div className="grid gap-2" data-testid="sample-diff">
                    {failed.message ? <p className="text-sm">{failed.message}</p> : null}
                    <Block title={t('problem.input')} text={failed.input} />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Block title={t('verdict.expected')} text={failed.expectedOutput ?? ''} />
                      <Block title={t('verdict.actual')} text={failed.actualOutput ?? ''} danger />
                    </div>
                  </div>
                ) : null}

                {onRestore ? (
                  <details className="rounded-lg border border-line p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      {t('problem.source')}
                    </summary>
                    <pre className="mt-2 max-h-64 overflow-auto font-mono text-xs">{s.source}</pre>
                  </details>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2">
                  {onRestore ? (
                    <Button variant="secondary" onClick={() => onRestore(s.source, s.languageId)}>
                      {t('problem.restore')}
                    </Button>
                  ) : null}
                  <Button onClick={onClose}>{t('verdict.backToCode')}</Button>
                </div>
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Block({ title, text, danger = false }: { title: string; text: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-muted">{title}</p>
      <pre
        className={`max-h-40 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-xs ${danger ? 'text-danger' : ''}`}
      >
        {text || ' '}
      </pre>
    </div>
  );
}
