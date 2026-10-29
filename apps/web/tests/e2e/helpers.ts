import { expect, type Locator, type Page } from '@playwright/test';

/** Reads a stored file straight from IndexedDB: the real source of truth. */
export async function storedFile(
  page: Page,
  id: string,
): Promise<{ content: string; name: string } | undefined> {
  return page.evaluate(
    (fileId) =>
      new Promise<{ content: string; name: string } | undefined>((resolve, reject) => {
        const req = indexedDB.open('pocketcode');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const get = req.result.transaction('files', 'readonly').objectStore('files').get(fileId);
          get.onsuccess = () => {
            resolve(get.result as { content: string; name: string } | undefined);
            req.result.close();
          };
          get.onerror = () => reject(get.error);
        };
      }),
    id,
  );
}

export const editor = (page: Page) => page.locator('.cm-content');

/** Current file id, from the URL (the URL is the home of "which file"). */
export function currentFileId(page: Page): string {
  const m = /\/files\/([^/?#]+)/.exec(page.url());
  if (!m) throw new Error(`no file in ${page.url()}`);
  return decodeURIComponent(m[1]!);
}

/** Tap on touch profiles, click elsewhere. */
export async function press(page: Page, target: Locator) {
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await (touch ? target.tap() : target.click());
}

/**
 * CodeMirror picks Ctrl or Cmd from the emulated user agent (Android → Ctrl, iOS → Cmd), not
 * from the host OS that Playwright's ControlOrMeta follows, so send both.
 */
export async function docEnd(page: Page) {
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Meta+End');
}

/**
 * New line, then text. Enter is its own step: CodeMirror defers Enter on Android user agents, and
 * a synthetic key burst right after it can merge into that deferred handling under emulation.
 */
export async function typeOnNewLine(page: Page, text: string) {
  const lines = page.locator('.cm-line');
  const before = await lines.count();
  await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(before + 1);
  await page.keyboard.type(text);
}

export async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toContainText('Saved on device');
}

/** From Home: creates a project and lands in its starter file. */
export async function createProject(page: Page, name = 'E2E', language = 'C++17') {
  await page.goto('/');
  await press(page, page.getByRole('button', { name: 'New project' }));
  const nameBox = page.getByLabel('Project name');
  await nameBox.fill(name);
  await page.getByLabel('Language').selectOption({ label: language });
  await press(page, page.getByRole('button', { name: 'Create' }));
  await expect(editor(page)).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/files\/[^/]+$/);
}

/** Makes the Files panel visible: a drawer on phones/tablets, a pane on desktop. */
export async function showFiles(page: Page) {
  const drawerState = () =>
    page.evaluate(
      () =>
        document.querySelector<HTMLElement>('[data-testid="files-drawer"]')?.dataset.state ?? null,
    );
  if ((await drawerState()) === 'open') return;
  // A closing drawer or sheet hides the rest of the page from the accessibility tree; let it finish.
  await expect.poll(drawerState).toBeNull();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const tree = page.getByRole('button', { name: 'New folder' });
  if (await tree.isVisible()) return;
  await press(page, page.getByRole('button', { name: 'Show files' }));
  await expect(tree).toBeVisible();
}

export async function createFile(page: Page, name: string) {
  await showFiles(page);
  await press(page, page.getByRole('button', { name: 'New file' }).first());
  const box = page.getByLabel('Name', { exact: true });
  await expect(box).toBeFocused();
  await box.fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('file-name')).toHaveText(name);
  // The drawer closes itself after opening the file; wait for it on small screens.
  await expect(page.getByTestId('files-drawer')).toHaveCount(0);
}

/** The snackbar's Undo (the toolbar has an Undo key too). */
export const snackbarUndo = (page: Page) =>
  page.locator('[role="status"]').getByRole('button', { name: 'Undo', exact: true });

export interface MockRunResult {
  outcome: 'ok' | 'compile_error' | 'runtime_error' | 'time_limit';
  stdout?: string;
  stderr?: string;
  compileOutput?: string;
  exitCode?: number | null;
}

/**
 * Stands in for the API's /runs endpoints (the main e2e suite runs without a backend):
 * POST answers 202, the first poll says "running", the next one returns `result`.
 * Returns the request bodies the page sent.
 */
export async function mockRuns(page: Page, result: MockRunResult) {
  const sent: unknown[] = [];
  let polls = 0;
  const id = '0190c7e2-0000-7000-8000-000000000001';
  await page.route('**/api/v1/runs', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: { id, status: 'queued', pollAfterMs: 100 } });
  });
  await page.route('**/api/v1/runs/*', async (route) => {
    polls++;
    const done = polls >= 2;
    await route.fulfill({
      json: {
        id,
        languageId: 'cpp17',
        status: done ? 'completed' : 'running',
        outcome: done ? result.outcome : null,
        stdout: done ? (result.stdout ?? '') : '',
        stderr: done ? (result.stderr ?? '') : '',
        compileOutput: done ? (result.compileOutput ?? '') : '',
        exitCode: done ? (result.exitCode ?? (result.outcome === 'ok' ? 0 : 1)) : null,
        timeMs: done ? 4 : null,
        memoryKb: done ? 3412 : null,
        truncated: false,
        createdAt: new Date().toISOString(),
        pollAfterMs: done ? null : 100,
      },
    });
  });
  return sent;
}

/** Signed-out session for screens that ask /me (no backend in the main suite). */
export async function mockSignedOut(page: Page) {
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } },
    }),
  );
}

/** Stands in for the problems API: one problem, its samples, and a scripted verdict. */
export async function mockProblems(
  page: Page,
  verdict: { verdict: string; passed: number; total: number; firstFailed?: unknown } = {
    verdict: 'AC',
    passed: 10,
    total: 10,
  },
) {
  const problem = {
    slug: 'sum-of-two',
    title: 'Sum of Two',
    difficulty: 'easy',
    tags: ['basics', 'math'],
    status: null,
    statementMd: 'Read two integers and print their sum.',
    inputFormat: 'One line with two integers $a$ and $b$.',
    outputFormat: 'Print $a + b$.',
    constraints: '',
    constraintsMd: '$-10^{18} \\le a, b \\le 10^{18}$',
    timeLimitMs: 2000,
    memoryLimitKb: 262144,
    checker: 'exact',
    samples: [
      { ordinal: 1, input: '2 3\n', output: '5\n' },
      { ordinal: 2, input: '-7 10\n', output: '3\n' },
    ],
  };
  await page.route('**/api/v1/tags', (r) =>
    r.fulfill({ json: { tags: [{ slug: 'math', name: 'Math', count: 1 }] } }),
  );
  await page.route('**/api/v1/problems?*', (r) =>
    r.fulfill({ json: { problems: [{ ...problem }], nextCursor: null } }),
  );
  await page.route('**/api/v1/problems', (r) =>
    r.fulfill({ json: { problems: [{ ...problem }], nextCursor: null } }),
  );
  await page.route('**/api/v1/problems/sum-of-two', (r) => r.fulfill({ json: problem }));
  await page.route('**/api/v1/me', (r) =>
    r.fulfill({
      json: {
        id: '0190c7e2-0000-7000-8000-0000000000aa',
        email: 'e2e@example.com',
        displayName: null,
        emailVerified: true,
        role: 'user',
        createdAt: new Date().toISOString(),
      },
    }),
  );
  await page.route('**/api/v1/me/progress', (r) =>
    r.fulfill({ json: { solved: 0, attempted: 0, byDifficulty: [], byTag: [] } }),
  );
  const submitted: unknown[] = [];
  await page.route('**/api/v1/problems/sum-of-two/submissions', async (r) => {
    submitted.push(r.request().postDataJSON());
    await r.fulfill({
      status: 202,
      json: { id: '0190c7e2-0000-7000-8000-0000000000bb', verdict: 'queued', pollAfterMs: 100 },
    });
  });
  await page.route('**/api/v1/submissions/*', (r) =>
    r.fulfill({
      json: {
        id: '0190c7e2-0000-7000-8000-0000000000bb',
        problem: 'sum-of-two',
        languageId: 'python3',
        maxTimeMs: 12,
        maxMemoryKb: 9000,
        createdAt: new Date().toISOString(),
        source: 'print(5)',
        compileOutput: '',
        firstFailed: null,
        pollAfterMs: null,
        ...verdict,
      },
    }),
  );
  return { submitted };
}
