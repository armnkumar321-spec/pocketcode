import { defineConfig, devices } from '@playwright/test';
import { E2E_SENTRY_DSN } from './tests/e2e/sentryDsn';

const PORT = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Four browser profiles at once starve a laptop that is doing other work; CI machines are idle.
  workers: process.env.CI ? undefined : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // Stage 2 gate: iPhone SE (320 px, WebKit), Pixel 7 (Chromium), iPad (WebKit), desktop.
  projects: [
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'ipad', use: { ...devices['iPad (gen 7)'] } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  // The production build, so the service worker and offline shell are real.
  webServer: {
    command: `pnpm exec vite build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never reuse: a leftover preview server would serve a stale build.
    reuseExistingServer: false,
    timeout: 120_000,
    // Error reporting is on in the e2e build, so every test runs with it (and its CSP origin);
    // security.spec intercepts what it would send. The host does not exist, so nothing leaves.
    env: { VITE_SENTRY_DSN: E2E_SENTRY_DSN },
  },
});
