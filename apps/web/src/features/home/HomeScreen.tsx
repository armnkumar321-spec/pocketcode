import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { usePrefs, useT } from '../../app/prefs';
import { filesRepo } from '../../data/filesRepo';
import { useLiveQuery } from '../../data/live';
import { metaRepo } from '../../data/metaRepo';
import { projectsRepo } from '../../data/projectsRepo';
import { relativeTime } from '../../i18n';
import { isIOS, isStandalone } from '../../lib/media';
import { formatBytes, isNearQuota, storageStatus, type StorageStatus } from '../../lib/storage';
import { Button } from '../../ui/Button';
import { buttonClass } from '../../ui/styles';
import { EmptyState } from '../../ui/EmptyState';
import { FileIcon, PlusIcon } from '../../ui/icons';
import { ScreenHeader } from '../../ui/ScreenHeader';

/**
 * The sheet (and Vaul with it) stays out of the shell (Blueprint §2 LCP budget): it loads on the
 * first tap, and is prefetched once the page has settled so that tap is instant.
 */
const loadSheet = () => import('../projects/NewProjectSheet');
const NewProjectSheet = lazy(() => loadSheet().then((m) => ({ default: m.NewProjectSheet })));
const PREFETCH_AFTER_LOAD_MS = 3000;

export function HomeScreen() {
  const t = useT();
  const { locale } = usePrefs();
  const [creating, setCreating] = useState(false);
  const [sheetWanted, setSheetWanted] = useState(false);
  const openSheet = (open: boolean) => {
    if (open) setSheetWanted(true);
    setCreating(open);
  };
  const [storage, setStorage] = useState<StorageStatus | null>(null);

  const last = useLiveQuery(async () => {
    const lo = await metaRepo.getLastOpened();
    const project = lo ? await projectsRepo.get(lo.projectId) : undefined;
    if (!lo || !project) return null;
    const file = lo.fileId ? await filesRepo.get(lo.fileId) : undefined;
    return { project, file: file ?? null };
  }, []);
  const recent = useLiveQuery(() => filesRepo.recent(5), []);
  const projectCount = useLiveQuery(() => projectsRepo.list().then((l) => l.length), []);

  useEffect(() => {
    void storageStatus().then(setStorage);
  }, []);

  useEffect(() => {
    const prefetch = () => window.setTimeout(() => void loadSheet(), PREFETCH_AFTER_LOAD_MS);
    if (document.readyState === 'complete') {
      const id = prefetch();
      return () => window.clearTimeout(id);
    }
    window.addEventListener('load', prefetch, { once: true });
    return () => window.removeEventListener('load', prefetch);
  }, []);

  const iosNudge = isIOS() && !isStandalone();

  return (
    <>
      <ScreenHeader title="PocketCode" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
          {iosNudge ? (
            <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm" role="note">
              {t('home.installNudge')}
            </p>
          ) : null}
          {storage && isNearQuota(storage) ? (
            <p className="rounded-xl border border-danger p-3 text-sm text-danger" role="alert">
              {t('home.storageNearFull', {
                used: formatBytes(storage.usage ?? 0, locale),
                quota: formatBytes(storage.quota ?? 0, locale),
              })}
            </p>
          ) : null}

          {last ? (
            <section
              className="rounded-2xl border border-line bg-surface p-4"
              aria-labelledby="continue-title"
            >
              <h2 id="continue-title" className="text-sm text-muted">
                {t('home.continue')}
              </h2>
              <p className="mt-1 truncate font-mono text-base font-semibold">
                {last.file?.name ?? last.project.name}
              </p>
              <p className="truncate text-sm text-muted">{last.project.name}</p>
              <Link
                to={
                  last.file
                    ? `/projects/${last.project.id}/files/${last.file.id}`
                    : `/projects/${last.project.id}`
                }
                className={buttonClass('primary', 'mt-3')}
                data-testid="continue"
              >
                {t('home.continueButton')}
              </Link>
            </section>
          ) : projectCount === 0 ? (
            <EmptyState title={t('home.welcomeTitle')} body={t('home.welcomeBody')} />
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button variant={last ? 'secondary' : 'primary'} onClick={() => openSheet(true)}>
              <PlusIcon width={18} height={18} />
              {t('home.newProject')}
            </Button>
            {projectCount ? (
              <Link
                to="/projects"
                className="inline-flex h-11 items-center px-3 text-sm font-semibold text-accent"
              >
                {t('home.allProjects')}
              </Link>
            ) : null}
          </div>

          <section aria-labelledby="recent-title">
            <h2 id="recent-title" className="mb-2 text-sm font-semibold">
              {t('home.recent')}
            </h2>
            {recent && recent.length === 0 ? (
              <p className="text-sm text-muted">{t('home.noRecent')}</p>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {recent?.map(({ file, projectName }) => (
                  <li key={file.id}>
                    <Link
                      to={`/projects/${file.projectId}/files/${file.id}`}
                      className="flex min-h-14 items-center gap-3 px-4 py-2"
                    >
                      <FileIcon width={18} height={18} className="shrink-0 text-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-sm">{file.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {projectName} · {relativeTime(locale, file.updatedAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
      {sheetWanted ? (
        <Suspense fallback={null}>
          <NewProjectSheet open={creating} onOpenChange={openSheet} />
        </Suspense>
      ) : null}
    </>
  );
}
