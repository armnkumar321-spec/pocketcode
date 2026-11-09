import { expect, test } from '@playwright/test';
import {
  createFile,
  createProject,
  currentFileId,
  docEnd,
  editor,
  press,
  showFiles,
  snackbarUndo,
  storedFile,
  typeOnNewLine,
  waitSaved,
} from './helpers';

test('full local flow: files, tabs with undo history, rename, delete with undo, reload', async ({
  page,
}) => {
  await createProject(page, 'Flow');
  const mainId = currentFileId(page);

  await createFile(page, 'sol.py');
  await editor(page).click();
  await page.keyboard.type('print(42)');
  await waitSaved(page);
  const solId = currentFileId(page);

  // Tabs: switch away and back; undo history survives the round trip.
  const tabs = page.getByTestId('file-tab');
  await expect(tabs).toHaveText(['main.cpp', 'sol.py']);
  await press(page, tabs.filter({ hasText: 'main.cpp' }));
  await expect(page.getByTestId('file-name')).toHaveText('main.cpp');
  await press(page, tabs.filter({ hasText: 'sol.py' }));
  await expect(editor(page)).toHaveText('print(42)');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('Control+z');
  await expect(editor(page)).not.toContainText('print(42)');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('Control+y');
  await expect(editor(page)).toContainText('print(42)');
  await waitSaved(page);

  // Rename re-detects the language.
  await showFiles(page);
  await press(page, page.getByRole('button', { name: 'Actions for sol.py' }));
  await press(page, page.getByRole('menuitem', { name: 'Rename' }));
  const box = page.getByLabel('Name', { exact: true });
  await box.fill('sol.js');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('file-name')).toHaveText('sol.js');
  await expect(page.getByTestId('save-status')).toContainText('JavaScript');

  // Delete with undo.
  await showFiles(page);
  await press(page, page.getByRole('button', { name: 'Actions for sol.js' }));
  await press(page, page.getByRole('menuitem', { name: 'Delete' }));
  await expect(page.getByTestId('snackbar')).toHaveText('Deleted “sol.js”');
  await expect(page.getByTestId('file-name')).toHaveText('main.cpp');
  await press(page, snackbarUndo(page));
  await showFiles(page);
  await expect(page.getByTestId('tree-item').filter({ hasText: 'sol.js' })).toBeVisible();

  // Everything is still there after a reload.
  await page.reload();
  await expect(editor(page)).toBeVisible();
  expect((await storedFile(page, solId))?.content).toBe('print(42)');
  expect((await storedFile(page, mainId))?.name).toBe('main.cpp');
});

test('folders nest and collapse', async ({ page }) => {
  await createProject(page, 'Tree');
  await showFiles(page);
  await press(page, page.getByRole('button', { name: 'New folder' }));
  await page.getByLabel('Name', { exact: true }).fill('lib');
  await page.keyboard.press('Enter');
  const folder = page.getByTestId('tree-item').filter({ hasText: 'lib' });
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await press(page, page.getByRole('button', { name: 'Actions for lib' }));
  await press(page, page.getByRole('menuitem', { name: 'New file' }));
  await page.getByLabel('Name', { exact: true }).fill('util.cpp');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('file-name')).toHaveText('util.cpp');
  await showFiles(page);
  await press(page, folder);
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('tree-item').filter({ hasText: 'util.cpp' })).toHaveCount(0);
});

test('projects list: rename, delete with undo, continue from home', async ({ page }) => {
  await createProject(page, 'Alpha');
  await editor(page).click();
  await docEnd(page);
  await typeOnNewLine(page, '// alpha');
  await waitSaved(page);

  await page.goto('/projects');
  await press(page, page.getByRole('button', { name: 'Actions for Alpha' }));
  await press(page, page.getByRole('menuitem', { name: 'Rename' }));
  await page.getByLabel('Project name').fill('Beta');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('project-row')).toContainText(['Beta']);

  await press(page, page.getByRole('button', { name: 'Actions for Beta' }));
  await press(page, page.getByRole('menuitem', { name: 'Delete' }));
  await expect(page.getByText('No projects yet.')).toBeVisible();
  await press(page, snackbarUndo(page));
  await expect(page.getByTestId('project-row')).toHaveCount(1);

  await page.goto('/');
  await press(page, page.getByTestId('continue'));
  await expect(editor(page)).toContainText('// alpha');
});

test('the New project sheet opens with a default name, from Home and from Projects', async ({
  page,
}) => {
  for (const path of ['/', '/projects']) {
    await page.goto(path);
    await page
      .getByRole('button', { name: /New project|Create your first project/ })
      .first()
      .click();
    await expect(page.getByLabel('Project name')).toHaveValue('My project');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Project name')).toBeHidden();
  }
});
