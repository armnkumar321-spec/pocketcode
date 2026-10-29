import { execSync } from 'node:child_process';
import { expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import {
  createFile,
  createProject,
  currentFileId,
  editor,
  press,
  showFiles,
  storedFile,
} from './helpers';

/**
 * Real end to end: web → API → queue → exec-adapter → sandbox → back. Needs the API on :3000
 * and the exec-adapter running (see HANDOFF.md). Opt in with FULLSTACK=1.
 */
test.skip(!process.env.FULLSTACK, 'set FULLSTACK=1 with the API and exec-adapter running');

/**
 * Behind the Vite proxy every browser shares one IP, so repeated local runs would trip the
 * (correct) per-IP sign-up and guest-run limits. Reset those counters in the dev Redis first.
 */
test.beforeAll(() => {
  const container = process.env.FULLSTACK_REDIS_CONTAINER ?? 'pocketcode-redis-1';
  execSync(
    `docker exec ${container} sh -c "for p in 'pc:rl:*' 'q:run:*' 'lock:run:*'; do redis-cli --scan --pattern \\"\\$p\\" | xargs -r redis-cli del >/dev/null; done"`,
  );
});

/** The top-bar Run (on desktop the docked console has its own Run button too). */
const topRun = (page: Parameters<typeof editor>[0]) =>
  page.getByRole('button', { name: 'Run', exact: true }).first();

async function replaceCode(page: Parameters<typeof editor>[0], code: string) {
  // The app's own Select all: CodeMirror maps Ctrl/Cmd+A per emulated platform, so keys vary.
  await press(page, page.getByRole('button', { name: 'More actions' }));
  await press(page, page.getByRole('menuitem', { name: 'Select all' }));
  await expect(editor(page)).toBeFocused();
  await page.keyboard.insertText(code);
}

test('sign up, run real C++ with stdin, tap a compile error, run Python as the same user', async ({
  page,
}) => {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto('/signup?next=/settings');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a long enough passphrase');
  await press(page, page.getByRole('button', { name: 'Create account' }));
  await expect(page.getByText(`Check ${email} for a link`)).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByTestId('signed-in-as')).toHaveText(`Signed in as ${email}`);

  await createProject(page, 'Real run', 'C++17');
  await press(page, topRun(page));
  const consoleEl = page.getByTestId('run-console');
  await press(page, consoleEl.getByRole('tab', { name: 'Input' }));
  await consoleEl.getByLabel('Standard input').fill('40 2\n');
  await press(page, consoleEl.getByRole('button', { name: 'Run', exact: true }));
  await press(page, consoleEl.getByRole('tab', { name: 'Output' }));
  await expect(consoleEl.getByTestId('stdout')).toHaveText('42\n', { timeout: 20_000 });
  await expect(consoleEl.getByTestId('run-meta')).toContainText('Finished');

  // Close the sheet (phones) before typing in the editor again.
  if (await consoleEl.getByRole('button', { name: 'Close console' }).isVisible()) {
    await press(page, consoleEl.getByRole('button', { name: 'Close console' }));
  }
  await replaceCode(page, '#include <cstdio>\nint main() {\n  int x = 1;\n  return y;\n}\n');
  await press(page, topRun(page));
  await expect(consoleEl.getByRole('tab', { name: /Errors/ })).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 20_000 },
  );
  await press(page, consoleEl.getByRole('button', { name: /Go to line 4/ }).first());
  await expect(page.locator('.cm-activeLine')).toHaveText('  return y;');

  await createFile(page, 'crash.py');
  await replaceCode(page, 'print("before")\nraise ValueError("boom")\n');
  await press(page, topRun(page));
  await expect(consoleEl.getByRole('tab', { name: /Errors/ })).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 20_000 },
  );
  await expect(consoleEl.getByTestId('errors')).toContainText('ValueError: boom');
  await press(page, consoleEl.getByRole('tab', { name: 'Output' }));
  await expect(consoleEl.getByTestId('stdout')).toHaveText('before\n');
  await expect(consoleEl.getByTestId('run-meta')).toContainText('Runtime error');
});

test('guests can run without an account (device quota)', async ({ page }) => {
  await createProject(page, 'Guest', 'JavaScript');
  await press(page, topRun(page));
  const consoleEl = page.getByTestId('run-console');
  await press(page, consoleEl.getByRole('tab', { name: 'Input' }));
  await consoleEl.getByLabel('Standard input').fill('2 3');
  await press(page, consoleEl.getByRole('button', { name: 'Run', exact: true }));
  await press(page, consoleEl.getByRole('tab', { name: 'Output' }));
  await expect(consoleEl.getByTestId('stdout')).toHaveText('5\n', { timeout: 20_000 });
});

test('Stage 4 gate: find, solve and see Accepted on a real problem in under 2 minutes', async ({
  page,
}) => {
  const started = Date.now();
  const email = `solve-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto('/signup?next=/problems');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a long enough passphrase');
  await press(page, page.getByRole('button', { name: 'Create account' }));
  await expect(page.getByText(`Check ${email} for a link`)).toBeVisible();

  await page.goto('/problems');
  await page.getByLabel('Search problems').fill('sum of two');
  await press(page, page.getByTestId('problem-row').filter({ hasText: 'Sum of Two' }));
  await press(page, page.getByRole('tab', { name: 'Code' }));
  await page.getByLabel('Language').selectOption('python3');
  await replaceCode(page, 'a, b = map(int, input().split())\nprint(a + b)\n');
  await press(page, page.getByRole('button', { name: 'Submit' }));
  await expect(page.getByTestId('verdict-sheet').getByTestId('verdict')).toHaveText('Accepted', {
    timeout: 60_000,
  });
  const seconds = (Date.now() - started) / 1000;
  test.info().annotations.push({ type: 'solve-seconds', description: seconds.toFixed(1) });
  expect(seconds).toBeLessThan(120);
});

/** Waits until this device has saved `content` and pushed it (no unsynced change left). */
async function waitPushed(page: Page, fileId: string, content: string) {
  await expect
    .poll(
      async () => {
        const f = (await storedFile(page, fileId)) as
          { content: string; dirty: number } | undefined;
        return f?.content === content && f.dirty === 0;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

test('Stage 4 sync gate: two devices, one account, a conflict resolved with Keep both', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const email = `sync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = 'a long enough passphrase';

  // Device A signs up and creates a project; it syncs on its own.
  await page.goto('/signup?next=/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await press(page, page.getByRole('button', { name: 'Create account' }));
  await expect(page.getByText(`Check ${email} for a link`)).toBeVisible();
  await createProject(page, 'Sync demo', 'Python 3');
  const fileId = currentFileId(page);
  await replaceCode(page, 'print("A1")\n');
  await waitPushed(page, fileId, 'print("A1")\n');
  await expect(page.getByTestId('save-status')).toContainText('Synced');

  // Device B: same account in its own browser context (own IndexedDB and cookies).
  const use = test.info().project.use;
  const contextB = await browser.newContext({
    ...(use as BrowserContextOptions),
    baseURL: use.baseURL ?? 'http://localhost:4173',
  });
  const b = await contextB.newPage();
  await b.goto('/login?next=/projects');
  await b.getByLabel('Email').fill(email);
  await b.getByLabel('Password', { exact: true }).fill(password);
  await press(b, b.getByRole('button', { name: 'Sign in' }));
  await press(b, b.getByRole('link', { name: /Sync demo/ }).first());
  await expect(editor(b)).toContainText('print("A1")', { timeout: 20_000 });

  // B edits offline while A edits online: the same file changed on both devices.
  await contextB.setOffline(true);
  await replaceCode(b, 'print("B offline")\n');
  await expect(b.getByTestId('save-status')).toContainText('Offline');
  await replaceCode(page, 'print("A2")\n');
  await waitPushed(page, fileId, 'print("A2")\n');

  // Back online, B's push is refused as a conflict: nothing is overwritten, B is asked.
  await contextB.setOffline(false);
  await press(b, b.getByTestId('conflict-banner'));
  const sheet = b.getByTestId('conflict-sheet');
  await expect(sheet.getByTestId('conflict-diff')).toContainText('print("B offline")');
  await expect(sheet.getByTestId('conflict-diff')).toContainText('print("A2")');
  await press(b, sheet.getByRole('button', { name: 'Keep both' }));
  await expect(b.getByTestId('conflict-banner')).toHaveCount(0);
  await expect(editor(b)).toContainText('print("A2")');

  // B's text survives as a copy, and reaches A too.
  await showFiles(b);
  await expect(b.getByText('main (conflict).py')).toBeVisible();
  await page.reload();
  await showFiles(page);
  await expect(page.getByText('main (conflict).py')).toBeVisible({ timeout: 30_000 });
  await contextB.close();
});

test('Stage 5: download my data, then delete the account (password required, data gone)', async ({
  page,
}) => {
  const email = `del-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = 'a long enough passphrase';
  await page.goto('/signup?next=/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await press(page, page.getByRole('button', { name: 'Create account' }));
  await expect(page.getByText(`Check ${email} for a link`)).toBeVisible();
  await createProject(page, 'Keep a copy', 'Python 3');
  const fileId = currentFileId(page);
  await replaceCode(page, 'print("mine")\n');
  await waitPushed(page, fileId, 'print("mine")\n');

  await page.goto('/settings');
  const data = page.getByTestId('account-data');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    press(page, data.getByRole('button', { name: 'Download my data' })),
  ]);
  expect(download.suggestedFilename()).toMatch(/^pocketcode-export-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(
    await download.createReadStream().then(async (s) => {
      let text = '';
      for await (const chunk of s) text += chunk;
      return text;
    }),
  ) as { account: { email: string }; projects: { name: string; files: { content: string }[] }[] };
  expect(exported.account.email).toBe(email);
  expect(exported.projects[0]).toMatchObject({ name: 'Keep a copy' });
  expect(exported.projects[0]!.files[0]!.content).toBe('print("mine")\n');

  await press(page, data.getByRole('button', { name: 'Delete account' }));
  const sheet = page.getByRole('dialog', { name: 'Delete account?' });
  await sheet.getByLabel('Password').fill('wrong password here');
  await press(page, sheet.getByRole('button', { name: 'Delete forever' }));
  await expect(sheet.getByRole('alert')).toHaveText('Password is incorrect.');
  await sheet.getByLabel('Password').fill(password);
  await press(page, sheet.getByRole('button', { name: 'Delete forever' }));
  await expect(page.getByText('Account deleted.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

  // Gone on the server (sign-in fails) and from this device.
  expect(await storedFile(page, fileId)).toBeUndefined();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await press(page, page.getByRole('button', { name: 'Sign in' }));
  await expect(page.getByText('Email or password is incorrect')).toBeVisible();
});
