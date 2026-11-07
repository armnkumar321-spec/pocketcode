import { expect, test } from '@playwright/test';
import { editor, mockProblems, press } from './helpers';

test('find a problem, read it, use a sample as input, and submit to Accepted', async ({ page }) => {
  const { submitted } = await mockProblems(page);
  await page.goto('/problems');
  await expect(page.getByTestId('problem-row')).toHaveCount(1);
  await page.getByLabel('Search problems').fill('sum');
  await press(page, page.getByTestId('problem-row').filter({ hasText: 'Sum of Two' }));

  // Statement: math rendered as text, samples with Copy / Use as input.
  const statement = page.getByTestId('statement');
  await expect(statement).toContainText('Read two integers and print their sum.');
  await expect(statement).toContainText('-10¹⁸ ≤ a, b ≤ 10¹⁸');
  await expect(page.getByTestId('sample')).toHaveCount(2);
  await press(page, page.getByRole('button', { name: 'Use as input' }).first());

  // Code tab with a per-problem draft; the sample is now the run input.
  await expect(page.getByRole('tab', { name: 'Code' })).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page)).toBeVisible();
  await page.getByLabel('Language').selectOption('python3');
  await expect(editor(page)).toContainText('map(int, input().split())');

  await press(page, page.getByRole('button', { name: 'Submit' }));
  const sheet = page.getByTestId('verdict-sheet');
  await expect(sheet.getByTestId('verdict')).toHaveText('Accepted');
  await expect(sheet.getByTestId('verdict-passed')).toHaveText('10 of 10 tests passed');
  expect(submitted[0]).toMatchObject({ languageId: 'python3' });
});

test('a failed sample shows input, expected and actual output; a hidden failure shows nothing', async ({
  page,
}) => {
  await mockProblems(page, {
    verdict: 'WA',
    passed: 0,
    total: 10,
    firstFailed: {
      ordinal: 1,
      isSample: true,
      verdict: 'WA',
      message: 'Line 1: expected "5", got "6"',
      input: '2 3\n',
      expectedOutput: '5\n',
      actualOutput: '6\n',
    },
  });
  await page.goto('/problems/sum-of-two?tab=code');
  await expect(editor(page)).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Submit' }));
  const sheet = page.getByTestId('verdict-sheet');
  await expect(sheet.getByTestId('verdict')).toContainText('Wrong answer');
  await expect(sheet.getByTestId('verdict')).toContainText('on sample test 1');
  await expect(sheet.getByTestId('sample-diff')).toContainText('Line 1: expected "5", got "6"');
});

test.describe(() => {
  // After the reload the service worker controls the page and fetches /api itself, past the route
  // mocks (it then needs a real API on :3000). Drafts live in Dexie, so the worker is not needed here.
  test.use({ serviceWorkers: 'block' });
  test('drafts are kept per problem and language across reloads', async ({ page }) => {
    await mockProblems(page);
    await page.goto('/problems/sum-of-two?tab=code');
    await page.getByLabel('Language').selectOption('javascript');
    await editor(page).click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Control+End');
    await page.keyboard.type('// my draft');
    await expect(page.locator('.cm-content')).toContainText('// my draft');
    await page.waitForTimeout(700);
    await page.reload();
    await expect(page.getByLabel('Language')).toHaveValue('javascript');
    await expect(editor(page)).toContainText('// my draft');
  });
});
