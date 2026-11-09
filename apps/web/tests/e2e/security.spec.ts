import { expect, test, type Page } from '@playwright/test';
import { buildCsp } from '../../headers.config';
import { E2E_SENTRY_ORIGIN } from './sentryDsn';
import { createProject, editor, mockProblems, mockRuns, press } from './helpers';

/**
 * Launch gate (Blueprint §16): CSP and HSTS on the web app. The preview server applies the same
 * headers as the Cloudflare Pages `_headers` file, so this exercises the production policy.
 */

// The e2e build reports errors (playwright.config), so its policy allows that one ingest origin.
const CONTENT_SECURITY_POLICY = buildCsp([E2E_SENTRY_ORIGIN]);

async function recordCspViolations(page: Page) {
  const seen: string[] = [];
  await page.exposeFunction('__cspViolation', (v: string) => seen.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __cspViolation(v: string): void }).__cspViolation(
        `${e.violatedDirective} blocked ${e.blockedURI || '(inline)'} at ${e.sourceFile}:${e.lineNumber}`,
      );
    });
  });
  page.on('console', (m) => {
    if (/content security policy/i.test(m.text())) seen.push(m.text());
  });
  return seen;
}

test('the app shell is served with the production security headers', async ({ request }) => {
  for (const path of ['/', '/projects', '/privacy']) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(h['strict-transport-security']).toBe('max-age=63072000; includeSubDomains');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
  }
  const csp = CONTENT_SECURITY_POLICY;
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");

  const sw = await request.get('/sw.js');
  expect(sw.headers()['cache-control']).toBe('no-cache');
});

test('nothing trips the CSP: editor, run console, settings, legal, service worker', async ({
  page,
}) => {
  const violations = await recordCspViolations(page);

  // Editor (CodeMirror injects its styles at runtime) and the run console sheet.
  await createProject(page, 'CSP');
  await expect(editor(page)).toBeVisible();
  await mockRuns(page, { outcome: 'ok', stdout: '5\n' });
  await press(page, page.getByRole('button', { name: 'Run', exact: true }));
  await expect(page.getByTestId('run-console').getByTestId('stdout')).toBeVisible();

  for (const path of ['/settings', '/privacy', '/terms', '/projects']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  // The service worker registered and took control under worker-src 'self'.
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  expect(violations).toEqual([]);
});

// A fresh page: once the service worker controls a page, it fetches /api itself and the route
// mocks below would not see those requests.
test('nothing trips the CSP: problem statement, Code tab, verdict sheet', async ({ page }) => {
  const violations = await recordCspViolations(page);
  await mockProblems(page);
  await page.goto('/problems/sum-of-two');
  await expect(page.getByTestId('statement')).toContainText('Read two integers');
  await press(page, page.getByRole('tab', { name: 'Code' }));
  await expect(editor(page)).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Submit' }));
  await expect(page.getByTestId('verdict-sheet').getByTestId('verdict')).toHaveText('Accepted');
  expect(violations).toEqual([]);
});

test('error reports reach the ingest host scrubbed: no user, cookies, queries or console output', async ({
  page,
}) => {
  const violations = await recordCspViolations(page);
  const envelopes: string[] = [];
  await page.route(`${E2E_SENTRY_ORIGIN}/**`, async (route) => {
    envelopes.push(route.request().postData() ?? '');
    await route.fulfill({ status: 200, body: '{}' });
  });
  await page.goto('/projects?token=should-not-leave');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The SDK loads when the page is idle; wait until it has replaced the early handlers.
  await expect
    .poll(() => page.evaluate(() => '__SENTRY__' in globalThis), { timeout: 15_000 })
    .toBe(true);
  await page.evaluate(() => {
    console.log('program output: secret stdout 42');
    document.cookie = 'pc_hint=cookie-value; path=/';
    setTimeout(() => {
      throw new Error('e2e crash');
    });
  });
  // Session updates may arrive first; wait for the envelope that carries the crash.
  await expect
    .poll(() => envelopes.some((e) => e.includes('e2e crash')), { timeout: 15_000 })
    .toBe(true);

  const all = envelopes.join('\n');
  expect(all).toContain('e2e crash');
  const event = all
    .split('\n')
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .find((o) => o && 'exception' in o) as Record<string, unknown>;
  expect(event).toBeTruthy();
  expect(event.user).toBeUndefined();
  expect((event.request as { url: string }).url).toMatch(/\/projects$/);
  expect(all).not.toContain('should-not-leave');
  expect(all).not.toContain('cookie-value');
  expect(all).not.toContain('secret stdout');
  expect(violations).toEqual([]);
});
