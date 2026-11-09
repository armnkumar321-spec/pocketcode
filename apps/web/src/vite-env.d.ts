/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Sentry DSN; unset = no error reporting (and no extra CSP origin). */
  readonly VITE_SENTRY_DSN?: string;
  /** Release name for Sentry, e.g. the commit SHA (CI). */
  readonly VITE_RELEASE?: string;
  /** staging | production (CI). */
  readonly VITE_ENVIRONMENT?: string;
}
