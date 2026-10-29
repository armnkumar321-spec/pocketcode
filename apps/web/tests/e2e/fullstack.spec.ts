import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { createFile, createProject, editor, press } from './helpers';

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
