/**
 * Privacy rules for error reports (Blueprint §15: log ids, not content; hash IPs; never user code).
 * Used by the web app and the API as the Sentry `beforeSend` / `beforeBreadcrumb` hooks, on top of
 * turning every data-collection option off (see `PRIVATE_DATA_COLLECTION`).
 *
 * Plain structural types, so this file does not depend on the Sentry SDK and stays out of the
 * web shell (only the lazily loaded reporting chunk imports it).
 */

/**
 * Sentry `dataCollection` with everything off. Sentry 11 defaults collect request bodies, queue
 * job arguments (our run jobs carry the user's source) and stack-frame local variables.
 */
export const PRIVATE_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as never[],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} as const;

const MAX_MESSAGE = 500;

interface ReportBreadcrumb {
  category?: string | undefined;
  message?: string | undefined;
  data?: Record<string, unknown> | undefined;
}
export interface ReportEvent {
  request?: { url?: string | undefined; method?: string | undefined } | undefined;
  user?: unknown;
  extra?: unknown;
  message?: string | undefined;
  breadcrumbs?: ReportBreadcrumb[] | undefined;
  exception?: { values?: { value?: string | undefined }[] | undefined } | undefined;
  contexts?: Record<string, unknown> | undefined;
}

/** Path only: query strings can carry search text or tokens (verify/reset links). */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/**
 * Drizzle's DrizzleQueryError message is "Failed query: <sql>\nparams: <values>", and the values
 * are user data (file content, stdin, emails). Keep the SQL (placeholders only), drop the values.
 * In a stack, the message sits before the first "    at" line.
 */
export function redactErrorText(text: string): string {
  return text
    .replace(/\nparams: [\s\S]*?(?=\n\s+at )/, '\nparams: [redacted]')
    .replace(/\nparams: (?![\s\S]*\n\s+at )[\s\S]*$/, '\nparams: [redacted]');
}

const clip = (s: string) => (s.length > MAX_MESSAGE ? `${s.slice(0, MAX_MESSAGE)}…` : s);

export function scrubBreadcrumb<T extends ReportBreadcrumb>(crumb: T): T | null {
  // Console output may echo program output or input; never forward it.
  if (crumb.category === 'console') return null;
  const out = { ...crumb };
  if (out.message) out.message = clip(stripQuery(out.message));
  if (out.data) {
    const keep: Record<string, unknown> = {};
    for (const k of ['method', 'status_code', 'url', 'from', 'to']) {
      const v = out.data[k];
      if (v !== undefined) keep[k] = typeof v === 'string' ? stripQuery(v) : v;
    }
    out.data = keep;
  }
  return out;
}

/** Keeps what is needed to find a bug (stack, route, release) and drops anything about the user. */
export function scrubEvent<T extends ReportEvent>(event: T): T {
  const out: T = { ...event };
  delete out.user;
  delete out.extra;
  if (out.request) {
    const { url, method } = out.request;
    // Only url (without query) and method survive: no data, headers, cookies or env.
    out.request = {
      ...(url ? { url: stripQuery(url) } : {}),
      ...(method ? { method } : {}),
    } as T['request'];
  }
  if (out.message) out.message = clip(redactErrorText(out.message));
  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((v) =>
        v.value ? { ...v, value: clip(redactErrorText(v.value)) } : v,
      ),
    } as T['exception'];
  }
  if (out.breadcrumbs) {
    out.breadcrumbs = out.breadcrumbs
      .map((b) => scrubBreadcrumb(b))
      .filter((b) => b !== null) as T['breadcrumbs'];
  }
  if (out.contexts) {
    const { os, browser, runtime, device, app, trace } = out.contexts;
    out.contexts = Object.fromEntries(
      Object.entries({ os, browser, runtime, device, app, trace }).filter(
        ([, v]) => v !== undefined,
      ),
    ) as T['contexts'];
  }
  return out;
}
