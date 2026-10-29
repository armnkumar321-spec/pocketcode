import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createProject, editor, mockRuns, mockSignedOut, press } from './helpers';

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(width);
}

test('every screen passes axe, has no horizontal overflow, and the right navigation', async ({
  page,
}) => {
  const width = page.viewportSize()!.width;
  await createProject(page, 'A11y');
  await expect(editor(page)).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  await mockRuns(page, { outcome: 'ok', stdout: '5\n' });
  await mockSignedOut(page);
  await press(page, page.getByRole('button', { name: 'Run', exact: true }));
  await expect(page.getByTestId('run-console').getByTestId('stdout')).toBeVisible();
  await expectNoAxeViolations(page);

  for (const path of ['/', '/projects', '/problems', '/settings', '/privacy', '/terms']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalOverflow(page);
  }

  // Bottom nav on phones, rail from 600 px.
  const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
  if (width < 600) expect(nav!.width).toBeGreaterThanOrEqual(width - 1);
  else expect(nav!.width).toBeLessThan(120);
});

test('no horizontal overflow at 320 px on every screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await createProject(page, 'Narrow project with a long name');
  await expectNoHorizontalOverflow(page);
  for (const path of ['/', '/projects', '/problems', '/settings', '/privacy', '/terms']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('settings apply instantly: font size, toolbar keys, theme, Hindi', async ({ page }) => {
  await createProject(page, 'Prefs');
  const projectUrl = page.url();
  await page.goto('/settings');
  await page.getByLabel('Font size').fill('20');
  await expect(page.getByTestId('font-preview')).toHaveCSS('font-size', '20px');
  await press(
    page,
    page.getByTestId('toolbar-key-settings').getByRole('button', { name: 'Semicolon' }),
  );
  await press(page, page.getByText('Dark', { exact: true }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.goto(projectUrl);
  await expect(page.locator('.cm-editor')).toHaveCSS('font-size', '20px');
  await expect(page.locator('[data-key="("]')).toBeVisible();
  await expect(page.locator('[data-key=";"]')).toHaveCount(0);

  await page.goto('/settings');
  await press(page, page.getByText('हिन्दी'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('सेटिंग्स');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('सेटिंग्स');
});

test('works offline after the first visit (service worker shell)', async ({ page, context }) => {
  await createProject(page, 'Offline');
  const url = page.url();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first page load is not controlled by the new worker; one reload hands it over.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.goto(url);
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Meta+End');
  await page.keyboard.type('// typed offline');
  await expect(page.getByTestId('save-status')).toContainText('Saved on device');
  await page.reload();
  await expect(editor(page)).toContainText('// typed offline');
  await page.goto('/projects');
  await expect(page.getByTestId('project-row')).toContainText(['Offline']);
});
