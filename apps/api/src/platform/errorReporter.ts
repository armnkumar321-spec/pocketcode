import { PRIVATE_DATA_COLLECTION, scrubBreadcrumb, scrubEvent } from '@pocketcode/shared';
import type { Config } from './config';
import { redactError } from './errorRedaction';

/**
 * Where unexpected server errors go (Blueprint §19: Sentry). Only 5xx and background-job failures
 * are reported; 4xx are the client's business. Context is ids and route names, never bodies,
 * source code, emails or IPs (Blueprint §15).
 */
export interface ErrorContext {
  /** Fastify route pattern, e.g. "/api/v1/runs/:id" (not the URL, which may carry tokens). */
  route?: string | undefined;
  method?: string | undefined;
  requestId?: string | undefined;
  /** Background task name, e.g. "results-worker". */
  task?: string | undefined;
  /** Execution or submission id (never content). */
  id?: string | undefined;
  provider?: string | undefined;
}

export interface ErrorReporter {
  capture(error: unknown, context?: ErrorContext): void;
  flush(timeoutMs?: number): Promise<void>;
}

export const noopReporter: ErrorReporter = {
  capture: () => {},
  flush: async () => {},
};

/** Sentry when SENTRY_DSN is set, otherwise a no-op. Loaded lazily so tests never touch it. */
export async function createErrorReporter(config: Config): Promise<ErrorReporter> {
  if (!config.SENTRY_DSN) return noopReporter;
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn: config.SENTRY_DSN,
    release: config.RELEASE,
    environment: config.SENTRY_ENVIRONMENT ?? config.NODE_ENV,
    // Errors only. No tracing: nothing is sampled, so no spans with queries or job data.
    dataCollection: PRIVATE_DATA_COLLECTION,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    // No auto-instrumentation (http, fastify, console, local variables, child processes,
    // sessions, spans): errors reach Sentry only through `capture` below or as uncaught crashes.
    defaultIntegrations: false,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.functionToStringIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      // Source lines around our own stack frames (server code, never user code).
      Sentry.contextLinesIntegration(),
      Sentry.nodeContextIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
    ],
  });
  return {
    capture(error, context = {}) {
      Sentry.withScope((scope) => {
        for (const [k, v] of Object.entries(context)) if (v) scope.setTag(k, v);
        Sentry.captureException(redactError(error));
      });
    },
    async flush(timeoutMs = 2000) {
      await Sentry.flush(timeoutMs);
    },
  };
}
