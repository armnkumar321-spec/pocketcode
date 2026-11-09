// Lazy chunk: only `errorReporting.ts` imports this, through import(). Never import it statically.
import { captureException, init } from '@sentry/browser';
import { PRIVATE_DATA_COLLECTION, scrubBreadcrumb, scrubEvent } from '@pocketcode/shared';

export function initSentry(dsn: string): (error: unknown) => void {
  init({
    dsn,
    release: (import.meta.env.VITE_RELEASE as string | undefined) || __APP_VERSION__,
    // One build serves staging and production, so the host tells them apart.
    environment:
      (import.meta.env.VITE_ENVIRONMENT as string | undefined) ||
      (import.meta.env.PROD ? location.hostname : 'development'),
    // Errors only: no performance tracing, no session replay.
    dataCollection: PRIVATE_DATA_COLLECTION,
    maxBreadcrumbs: 30,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
  return (error) => {
    captureException(error);
  };
}
