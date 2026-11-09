import { expect, test, type Page, type Route } from '@playwright/test';
import { createProject, editor, mockProblems, mockSignedOut, press } from './helpers';

/**
 * Error and empty states (Stage 5): every failure says what happened in the app's own words
 * (localized, never the server's English or a raw code) and offers a way forward.
 */

// Once a service worker controls the page it fetches /api itself, past these route mocks.
test.use({ serviceWorkers: 'block' });

const SERVER_TEXT = 'English server message';
const fail = (status: number, code: string, details?: unknown) => (route: Route) =>
  route.fulfill({
    status,
    json: { error: { code, message: SERVER_TEXT, ...(details ? { details } : {}) } },
  });

async function expectToast(page: Page, text: string | RegExp) {
  const toast = page.getByTestId('snackbar');
  await expect(toast).toContainText(text);
  await expect(toast).not.toContainText(SERVER_TEXT);
}

test('problems list: a server error says so and Retry recovers; offline says offline', async ({
  page,
}) => {
  await mockProblems(page);
  let down = true;
  await page.route('**/api/v1/problems?*', async (route) =>
    down ? fail(500, 'INTERNAL')(route) : route.fallback(),
  );
  await page.route('**/api/v1/problems', async (route) =>
    down ? fail(500, 'INTERNAL')(route) : route.fallback(),
  );
  await page.goto('/problems');
  await expect(page.getByText('Something went wrong on our side')).toBeVisible();
  await expect(page.getByText(SERVER_TEXT)).toHaveCount(0);
  down = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('problem-row')).toHaveCount(1);

  await page.route('**/api/v1/problems*', (route) => route.abort('internetdisconnected'));
  await page.goto('/problems?q=zzz');
  await expect(page.getByText('Problems need a connection the first time')).toBeVisible();
});

test('problems list: no match with filters offers Clear filters', async ({ page }) => {
  await mockProblems(page);
  await page.route('**/api/v1/problems?*', (route) =>
    route.request().url().includes('difficulty=hard')
      ? route.fulfill({ json: { problems: [], nextCursor: null } })
      : route.fallback(),
  );
  await page.goto('/problems?difficulty=hard');
  await expect(page.getByText('No problems match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/problems$/);
  await expect(page.getByTestId('problem-row')).toHaveCount(1);
});

test('problem page: the edge cannot reach the API (502) → server message, Retry and Back', async ({
  page,
}) => {
  await mockProblems(page);
  await page.route('**/api/v1/problems/sum-of-two', fail(502, 'INTERNAL'));
  await page.goto('/problems/sum-of-two');
  await expect(
    page.getByRole('heading', { level: 1, name: /Something went wrong on our side/ }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/^Something went wrong on our side.* · PocketCode$/);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to problems' })).toBeVisible();
});

test('runs: quota, too much code, and no connection are explained', async ({ page }) => {
  await mockSignedOut(page);
  await createProject(page, 'Errors');
  // The editor's own Run (the console has one too once it opens).
  const runButton = page.getByRole('banner').getByRole('button', { name: 'Run', exact: true });

  await page.route(
    '**/api/v1/runs',
    fail(429, 'QUOTA_EXCEEDED', { reason: 'guest_hourly', limit: 10 }),
  );
  await press(page, runButton);
  await expectToast(page, 'You have used the free runs for now. Sign in for more.');
  // The run never started, so no empty console is left over the editor.
  await expect(page.getByRole('dialog', { name: 'Run console' })).toBeHidden();

  await page.route('**/api/v1/runs', (route) => route.abort('internetdisconnected'));
  await press(page, runButton);
  await expectToast(page, 'No connection. Check your internet and try again.');

  // Over 64 KB: refused before any request.
  let sent = 0;
  await page.route('**/api/v1/runs', (route) => {
    sent++;
    return route.abort();
  });
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('x'.repeat(70_000));
  await expect(editor(page)).toContainText('xxxxxxxx');
  await press(page, runButton);
  await expectToast(page, 'Code is limited to 64 KB.');
  expect(sent).toBe(0);
});

test('submit: a busy judge and an ended session are explained, with Sign in', async ({ page }) => {
  await mockProblems(page);
  await page.goto('/problems/sum-of-two?tab=code');
  await expect(editor(page)).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit' });

  await page.route(
    '**/api/v1/problems/sum-of-two/submissions',
    fail(429, 'QUOTA_EXCEEDED', { reason: 'concurrent' }),
  );
  await press(page, submit);
  await expectToast(page, 'Your last submission is still being judged.');

  await page.route('**/api/v1/problems/sum-of-two/submissions', fail(401, 'UNAUTHENTICATED'));
  await press(page, submit);
  await expectToast(page, 'You were signed out. Sign in again to continue.');
  await page.getByRole('status').getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('sign-in: a wrong password and a locked account are explained', async ({ page }) => {
  await mockSignedOut(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill('someone@example.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong password here');
  await page.route('**/api/v1/auth/login', fail(401, 'INVALID_CREDENTIALS'));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.');

  await page.route('**/api/v1/auth/login', fail(429, 'RATE_LIMITED', { reason: 'lockout' }));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Too many sign-in attempts');
});

test('an unknown address shows "Page not found" with a way home', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.getByTestId('route-error')).toContainText('Page not found');
  await expect(page).toHaveTitle('Page not found · PocketCode');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test.describe('lost code chunks', () => {
  // With service workers blocked (above) this is the visitor whose worker has not installed yet;
  // a worker would serve its cached copy of the chunk.
  test('a screen whose code is gone after a deploy asks to reload, without technical text', async ({
    page,
  }) => {
    await page.route(/\/assets\/SettingsScreen-[^/]+\.js$/, (route) => route.abort());
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Settings' })
      .click();
    const screen = page.getByTestId('route-error');
    await expect(screen).toContainText('PocketCode was updated');
    await expect(screen).toContainText('Your work is saved on this device.');
    await expect(screen).not.toContainText(/import|module|\.js/i);
    await expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
  });
});

test('errors are shown in Hindi when the app is in Hindi', async ({ page }) => {
  await mockProblems(page);
  await page.goto('/settings');
  await page.getByText('हिन्दी', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'हिन्दी' })).toBeChecked();
  await page.route('**/api/v1/problems?*', fail(500, 'INTERNAL'));
  await page.route('**/api/v1/problems', fail(500, 'INTERNAL'));
  await page.goto('/problems');
  await expect(page.getByText('हमारी तरफ़ कुछ गड़बड़ हुई')).toBeVisible();
  await expect(page.getByRole('button', { name: 'फिर कोशिश करें' })).toBeVisible();
});
