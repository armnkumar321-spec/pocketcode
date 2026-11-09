import { useEffect } from 'react';
import { isRouteErrorResponse, Outlet, useMatch, useRouteError } from 'react-router';
import { UpdatePrompt } from '../features/pwa/UpdatePrompt';
import { isChunkLoadError } from '../lib/errorMessage';
import { reportError } from '../lib/errorReporting';
import { flushAll } from '../lib/flushRegistry';
import { syncIOSFocusZoom } from '../lib/iosViewport';
import { MQ, useMediaQuery } from '../lib/media';
import { applyTheme, watchSystemTheme } from '../lib/theme';
import { SnackbarHost } from '../ui/Snackbar';
import { Button } from '../ui/Button';
import { BottomNav, Rail } from './Nav';
import { RouteAnnouncer } from './RouteAnnouncer';
import { usePrefs, useT } from './prefs';

/** Shell per breakpoint: bottom nav (phone), rail (≥600 px); screens render in the outlet. */
export function RootLayout() {
  const { editor, locale } = usePrefs();
  const rail = useMediaQuery(MQ.rail);
  // Full-screen work views (editor, problem page) hide the bottom nav; they have their own back.
  const inProject = useMatch('/projects/:projectId/*') !== null;
  const inProblem = useMatch('/problems/:slug') !== null;
  const inEditor = inProject || inProblem;

  useEffect(() => {
    applyTheme(editor.theme);
    return watchSystemTheme(editor.theme);
  }, [editor.theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => syncIOSFocusZoom(editor.fontSize), [editor.fontSize]);

  return (
    <div className="app-shell bg-bg text-fg">
      <div className="flex min-h-0 flex-1">
        {rail ? <Rail /> : null}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Outlet />
        </div>
      </div>
      {!rail && !inEditor ? <BottomNav /> : null}
      <RouteAnnouncer />
      <SnackbarHost />
      <UpdatePrompt />
    </div>
  );
}

/**
 * Root error screen: a page that does not exist, a screen whose code could not be loaded (after a
 * deploy, or offline), or a crash. Never shows the raw error; crashes go to error reporting.
 */
export function RouteError() {
  const error = useRouteError();
  const t = useT();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const chunk = isChunkLoadError(error);
  useEffect(() => {
    // Expected cases (a wrong URL, a deploy, offline) are not bugs.
    if (!isRouteErrorResponse(error) && !chunk) reportError(error);
  }, [error, chunk]);

  const reload = async () => {
    await flushAll().catch(() => {});
    window.location.reload();
  };
  const [title, body] = notFound
    ? [t('err.notFoundTitle'), undefined]
    : chunk && !navigator.onLine
      ? [t('err.offlineScreen'), undefined]
      : chunk
        ? [t('err.updatedTitle'), t('err.updatedBody')]
        : [t('err.crashTitle'), t('err.crashBody')];

  // The RouteAnnouncer lives in the layout this screen replaces.
  useEffect(() => {
    document.title = `${title} · PocketCode`;
  }, [title]);

  return (
    <div className="app-shell bg-bg text-fg">
      <main
        className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center gap-3 px-6 text-center"
        data-testid="route-error"
      >
        <h1 className="text-base font-semibold">{title}</h1>
        {body ? <p className="text-sm text-muted">{body}</p> : null}
        {notFound ? null : <Button onClick={() => void reload()}>{t('common.reload')}</Button>}
        <a href="/" className="inline-flex min-h-11 items-center text-accent underline">
          {t('nav.home')}
        </a>
      </main>
    </div>
  );
}
