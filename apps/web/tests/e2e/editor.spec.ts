import { expect, test, type Page } from '@playwright/test';

const SCRATCH_ID = 'scratch-cpp17';

/** Reads the persisted file straight from IndexedDB: the real source of truth. */
async function storedContent(page: Page): Promise<string | undefined> {
  return page.evaluate(
    (id) =>
      new Promise<string | undefined>((resolve, reject) => {
        const req = indexedDB.open('pocketcode');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('files', 'readonly');
          const get = tx.objectStore('files').get(id);
          get.onsuccess = () => {
            resolve((get.result as { content: string } | undefined)?.content);
            req.result.close();
          };
          get.onerror = () => reject(get.error);
        };
      }),
    SCRATCH_ID,
  );
}

async function openEditor(page: Page) {
  await page.goto('/');
  const content = page.locator('.cm-content');
  await expect(content).toBeVisible();
  await expect(page.getByTestId('file-name')).toHaveText(/main\.cpp/);
  return content;
}

/**
 * CodeMirror picks Ctrl or Cmd from the emulated user agent (Android → Ctrl, iOS → Cmd), not from
 * the host OS that Playwright's ControlOrMeta follows, so send both.
 */
async function docEnd(page: Page) {
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Meta+End');
}

/**
 * New line, then text. Enter is its own step: CodeMirror defers Enter on Android user agents, and
 * a synthetic key burst right after it can merge into that deferred handling under emulation.
 */
async function typeOnNewLine(page: Page, text: string) {
  const lines = page.locator('.cm-line');
  const before = await lines.count();
  await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(before + 1);
  await page.keyboard.type(text);
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText('Saved on device');
}

function program(lines: number): string {
  const body = Array.from(
    { length: lines - 4 },
    (_, i) => `    total += a[${i}] * ${i}; // line ${i + 3}`,
  );
  return ['#include <bits/stdc++.h>', 'int main() {', ...body, '    return 0;', '}'].join('\n');
}

test('editor content has mobile text attributes off', async ({ page }) => {
  const content = await openEditor(page);
  await expect(content).toHaveAttribute('autocapitalize', 'off');
  await expect(content).toHaveAttribute('autocorrect', 'off');
  await expect(content).toHaveAttribute('spellcheck', 'false');
});

test('a 300-line file edits and saves', async ({ page }) => {
  const content = await openEditor(page);
  await content.click();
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
  const saved = await storedContent(page);
  expect(saved?.split('\n')).toHaveLength(300);
  expect(saved?.endsWith('}int x = 42;')).toBe(true);
});

test('text survives a reload after autosave', async ({ page }) => {
  const content = await openEditor(page);
  await content.click();
  await docEnd(page);
  await typeOnNewLine(page, '// survives-reload');
  await waitSaved(page);
  await page.reload();
  await expect(page.locator('.cm-content')).toContainText('// survives-reload');
});

test('an immediate reload still keeps the last edit (flush on hide)', async ({ page }) => {
  const content = await openEditor(page);
  await content.click();
  await docEnd(page);
  await typeOnNewLine(page, '// no-wait');
  // Reload inside the 500 ms debounce window: only the visibilitychange/pagehide flush can save it.
  await page.reload();
  await expect(page.locator('.cm-content')).toContainText('// no-wait');
});

test('text survives the tab being closed', async ({ page, context }) => {
  const content = await openEditor(page);
  await content.click();
  await docEnd(page);
  await typeOnNewLine(page, '// survives-tab-close');
  await page.waitForTimeout(700);
  await page.close();

  const next = await context.newPage();
  await next.goto('/');
  await expect(next.locator('.cm-content')).toContainText('// survives-tab-close');
});

test('toolbar keys insert text without taking focus from the editor', async ({ page }) => {
  const content = await openEditor(page);
  await content.click();
  await docEnd(page);
  await typeOnNewLine(page, 'f');
  await page.locator('[data-key="("]').tap();
  await page.keyboard.type('x');
  await page.locator('[data-key=")"]').tap();
  await page.locator('[data-key=";"]').tap();

  await expect(content).toBeFocused();
  await expect(page.locator('.cm-activeLine')).toHaveText('f(x);');

  await page.locator('[data-key="undo"]').tap();
  await expect(content).toBeFocused();
});

test('toolbar keys meet the 44 px touch target', async ({ page }) => {
  await openEditor(page);
  const box = await page.locator('[data-key="tab"]').boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
});

test('no horizontal overflow at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openEditor(page);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(320);
});

test('mock run opens the console with output, and errors for a compile error', async ({ page }) => {
  const content = await openEditor(page);
  await page.getByRole('button', { name: '▶ Run' }).tap();
  const sheet = page.getByTestId('run-console');
  await expect(sheet.getByTestId('stdout')).toContainText('no code was executed');

  // The sheet is modal: close it to get back to the editor.
  await sheet.getByRole('button', { name: 'Close console' }).tap();
  await expect(sheet).toBeHidden();
  await content.click();
  await docEnd(page);
  await typeOnNewLine(page, '// MOCK_COMPILE_ERROR');
  await page.getByRole('button', { name: '▶ Run' }).tap();
  await expect(sheet.getByRole('tab', { name: /Errors/ })).toHaveAttribute('aria-selected', 'true');
  await expect(sheet.getByRole('tabpanel')).toContainText('main.cpp:11:1: error');

  // Input tab: stdin reaches the (mock) run.
  await sheet.getByRole('tab', { name: 'Input' }).tap();
  await sheet.getByLabel('Standard input').fill('2 3');
  await sheet.getByRole('tab', { name: 'Output' }).tap();
  await expect(sheet.getByRole('tabpanel')).toContainText('Failed');
});

test('language switch lazy-loads and keeps a file per language', async ({ page }) => {
  await openEditor(page);
  await page.getByLabel('Language').selectOption('python3');
  await expect(page.getByTestId('file-name')).toHaveText(/main\.py/);
  await expect(page.locator('.cm-content')).toContainText('map(int, input().split())');
  await page.reload();
  await expect(page.getByTestId('file-name')).toHaveText(/main\.py/);
});
