import type { Plugin } from 'vite';

/**
 * Security and cache headers for the static web app (Blueprint §15/§16 launch gate: CSP, HSTS).
 *
 * One source for both places that serve the build:
 * - `dist/_headers` for Cloudflare Pages (Blueprint §19), emitted at build time;
 * - `vite preview`, so every Playwright e2e run executes under the production CSP.
 *
 * The dev server is left alone: Vite's HMR and React Refresh need inline scripts and websockets.
 */

/**
 * Scripts are 'self' only: no inline scripts, no eval (theme-boot.js is an external file).
 * Styles allow 'unsafe-inline' because CodeMirror (style-mod) and Vaul inject <style> elements at
 * runtime, and a static host cannot hand out nonces. Style injection cannot run script, so the XSS
 * protection that matters (script-src) stays strict.
 * The API is same-origin (/api), so connect-src is 'self', plus Sentry's ingest origin when the
 * build sets VITE_SENTRY_DSN.
 */
export function buildCsp(connectExtra: string[] = []): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ['connect-src', "'self'", ...connectExtra].join(' '),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** The policy without error reporting (dev builds, e2e). */
export const CONTENT_SECURITY_POLICY = buildCsp();

/** The Sentry ingest origin from a DSN (https://key@o1.ingest.sentry.io/2 → https://o1.ingest.sentry.io). */
export function sentryOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    return u.protocol === 'https:' ? u.origin : null;
  } catch {
    return null;
  }
}

export interface HeaderRule {
  /** Cloudflare Pages path pattern: exact, or ending in `*`. */
  path: string;
  headers: Record<string, string>;
}

export function headerRules(csp: string = CONTENT_SECURITY_POLICY): HeaderRule[] {
  return [
    {
      path: '/*',
      headers: {
        'Content-Security-Policy': csp,
        // Two years. Not `preload`: that list is hard to leave, so it is a separate decision.
        'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Permissions-Policy':
          'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
      },
    },
    // Hashed file names never change content.
    { path: '/assets/*', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    // The service worker must be revalidated, or an update can be stuck behind the HTTP cache.
    { path: '/sw.js', headers: { 'Cache-Control': 'no-cache' } },
  ];
}

export const HEADER_RULES: HeaderRule[] = headerRules();

/** Cloudflare Pages `_headers` file text. */
export function toHeadersFile(rules: HeaderRule[] = HEADER_RULES): string {
  return (
    rules
      .map(
        (r) =>
          `${r.path}\n${Object.entries(r.headers)
            .map(([k, v]) => `  ${k}: ${v}`)
            .join('\n')}`,
      )
      .join('\n') + '\n'
  );
}

/** Headers for a request path, matched the way Pages does (every matching rule applies). */
export function headersFor(pathname: string, rules: HeaderRule[] = HEADER_RULES) {
  const out: Record<string, string> = {};
  for (const r of rules) {
    const hit = r.path.endsWith('*')
      ? pathname.startsWith(r.path.slice(0, -1))
      : pathname === r.path;
    if (hit) Object.assign(out, r.headers);
  }
  return out;
}

export function securityHeaders(opts: { sentryDsn?: string | undefined } = {}): Plugin {
  const origin = sentryOrigin(opts.sentryDsn);
  const rules = headerRules(buildCsp(origin ? [origin] : []));
  return {
    name: 'pocketcode-security-headers',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: toHeadersFile(rules) });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0]!;
        // /api is the API's own response (proxied); it sets its own headers.
        if (!pathname.startsWith('/api/')) {
          for (const [k, v] of Object.entries(headersFor(pathname, rules))) res.setHeader(k, v);
        }
        next();
      });
    },
  };
}
