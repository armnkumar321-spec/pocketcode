import { useEffect } from 'react';
import { isRouteErrorResponse, Link, Outlet, useMatch, useRouteError } from 'react-router';
import { UpdatePrompt } from '../features/pwa/UpdatePrompt';
import { reportError } from '../lib/errorReporting';
import { syncIOSFocusZoom } from '../lib/iosViewport';
import { MQ, useMediaQuery } from '../lib/media';
import { applyTheme, watchSystemTheme } from '../lib/theme';
import { SnackbarHost } from '../ui/Snackbar';
import { EmptyState } from '../ui/EmptyState';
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

export function RouteError() {
  const error = useRouteError();
  const t = useT();
  // Crashes are reported; "not found" route responses are not errors.
  useEffect(() => {
    if (!isRouteErrorResponse(error)) reportError(error);
  }, [error]);
  return (
    <div className="app-shell bg-bg text-fg">
      <EmptyState
        title="Something went wrong"
        body={error instanceof Error ? error.message : String(error ?? '')}
        action={
          <Link to="/" className="text-accent underline">
            {t('nav.home')}
          </Link>
        }
      />
    </div>
  );
}
