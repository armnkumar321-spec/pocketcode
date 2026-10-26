import { expect, test } from '@playwright/test';
import {
  createProject,
  currentFileId,
  docEnd,
  editor,
  mockRuns,
  press,
  storedFile,
  typeOnNewLine,
  waitSaved,
} from './helpers';

function program(lines: number): string {
  const body = Array.from(
    { length: lines - 4 },
    (_, i) => `    total += a[${i}] * ${i}; // line ${i + 3}`,
  );
  return ['#include <bits/stdc++.h>', 'int main() {', ...body, '    return 0;', '}'].join('\n');
}

test.beforeEach(async ({ page }) => {
  await createProject(page);
});

test('editor content has mobile text attributes off', async ({ page }) => {
  for (const [attr, value] of [
    ['autocapitalize', 'off'],
    ['autocorrect', 'off'],
    ['spellcheck', 'false'],
  ]) {
    await expect(editor(page)).toHaveAttribute(attr!, value!);
  }
});

test('a 300-line file edits and saves', async ({ page }) => {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(program(300));
  await docEnd(page);
  const keys = 'int x = 42;';
  const start = Date.now();
  await page.keyboard.type(keys);
  const perKey = (Date.now() - start) / keys.length;
  test.info().annotations.push({ type: 'keystroke-ms', description: perKey.toFixed(1) });
  // Emulated desktop numbers are not a phone benchmark; this only catches gross regressions.
  expect(perKey).toBeLessThan(100);
  await waitSaved(page);
  const saved = await storedFile(page, currentFileId(page));
  expect(saved?.content.split('\n')).toHaveLength(300);
  expect(saved?.content.endsWith('}int x = 42;')).toBe(true);
});

test('text survives a reload, an immediate reload, and closing the tab', async ({
  page,
  context,
}) => {
  await editor(page).click();
  await docEnd(page);
  await typeOnNewLine(page, '// after-autosave');
  await waitSaved(page);
  await page.reload();
  await expect(editor(page)).toContainText('// after-autosave');

  await editor(page).click();
  await docEnd(page);
  await typeOnNewLine(page, '// no-wait');
  // Inside the 500 ms debounce: only the hide flush + crash journal can save this (ADR 0001).
  await page.reload();
  await expect(editor(page)).toContainText('// no-wait');

  await editor(page).click();
  await docEnd(page);
  await typeOnNewLine(page, '// tab-closed');
  await page.waitForTimeout(700);
  const url = page.url();
  await page.close();
  const next = await context.newPage();
  await next.goto(url);
  await expect(editor(next)).toContainText('// tab-closed');
});

test('toolbar keys insert text without taking focus from the editor', async ({ page }) => {
  await editor(page).click();
  await docEnd(page);
  await typeOnNewLine(page, 'f');
  await press(page, page.locator('[data-key="("]'));
  await page.keyboard.type('x');
  await press(page, page.locator('[data-key=")"]'));
  await press(page, page.locator('[data-key=";"]'));
  await expect(editor(page)).toBeFocused();
  await expect(page.locator('.cm-activeLine')).toHaveText('f(x);');
  const box = await page.locator('[data-key="tab"]').boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
});

test('find and replace', async ({ page }) => {
  await press(page, page.getByRole('button', { name: 'More actions' }));
  await press(page, page.getByRole('menuitem', { name: 'Find & replace' }));
  const find = page.getByRole('textbox', { name: 'Find' });
  await expect(find).toBeFocused();
  await find.fill('cin');
  await expect(page.locator('.pc-search-count')).toHaveText(/of 1$/);
  await press(page, page.getByRole('button', { name: 'Show replace' }));
  await page.getByRole('textbox', { name: 'Replace with' }).fill('std::cin');
  await press(page, page.getByRole('button', { name: 'All', exact: true }));
  await expect(editor(page)).toContainText('std::cin >> a >> b;');
});

test('run sends the file, shows output, and needs a connection', async ({ page, context }) => {
  const sent = await mockRuns(page, { outcome: 'ok', stdout: '5\n' });
  await press(page, page.getByRole('button', { name: 'Run', exact: true }));
  const consoleEl = page.getByTestId('run-console');
  await expect(consoleEl.getByTestId('stdout')).toHaveText('5\n');
  await expect(consoleEl.getByTestId('run-meta')).toContainText('Finished');
  expect(sent[0]).toMatchObject({
    languageId: 'cpp17',
    entry: 'main.cpp',
    files: [{ name: 'main.cpp' }],
  });
  await press(page, consoleEl.getByRole('button', { name: 'Close console' }));
  await expect(consoleEl).toHaveCount(0);

  await context.setOffline(true);
  await expect(page.getByRole('button', { name: /Needs connection/ })).toBeVisible();
  await expect(page.getByTestId('save-status')).toContainText('Offline');
});

test('compile errors are tappable and jump to the line', async ({ page }) => {
  await mockRuns(page, {
    outcome: 'compile_error',
    compileOutput:
      "main.cpp: In function 'int main()':\nmain.cpp:6:5: error: 'cinn' was not declared in this scope",
  });
  await press(page, page.getByRole('button', { name: 'Run', exact: true }));
  const consoleEl = page.getByTestId('run-console');
  await expect(consoleEl.getByRole('tab', { name: /Errors/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await press(page, consoleEl.getByRole('button', { name: 'Go to line 6' }));
  await expect(page.locator('.cm-activeLine')).toHaveText('    cin >> a >> b;');
  await expect(editor(page)).toBeFocused();
});
