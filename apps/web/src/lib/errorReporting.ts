/**
 * Error reporting (Blueprint §19: Sentry). Off unless the build sets VITE_SENTRY_DSN.
 *
 * The SDK is loaded lazily, after the app is idle, so it costs the shell nothing (Blueprint §2
 * budget). Errors that happen before it loads are kept and sent once it is ready. Everything that
 * leaves the device goes through the privacy scrubber in `@pocketcode/shared` (telemetry.ts).
 */

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const MAX_EARLY = 20;
const LOAD_DELAY_MS = 5000;

type Report = (error: unknown) => void;

let report: Report | null = null;
const early: unknown[] = [];

const keep = (error: unknown) => {
  if (early.length < MAX_EARLY) early.push(error);
};

const onError = (e: ErrorEvent) => keep(e.error ?? e.message);
const onRejection = (e: PromiseRejectionEvent) => keep(e.reason);

/** Reports an error that the app caught itself (route error boundary). */
export function reportError(error: unknown): void {
  if (!DSN) return;
  if (report) report(error);
  else keep(error);
}

/** Call once at startup. */
export function startErrorReporting(): void {
  if (!DSN || typeof window === 'undefined') return;
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  const load = () =>
    import('./sentry')
      .then(({ initSentry }) => {
        // The SDK installs its own global handlers from here on.
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        report = initSentry(DSN);
        for (const error of early.splice(0)) report(error);
      })
      .catch(() => {
        // Offline or blocked: reporting is best effort and never affects the app.
      });
  // Well after the page has loaded, so the 30 KB SDK never competes with the shell or the first
  // route for a slow connection (Blueprint §2 LCP budget). Errors before then are kept.
  const later = () =>
    window.setTimeout(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 5000 });
      else load();
    }, LOAD_DELAY_MS);
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}
