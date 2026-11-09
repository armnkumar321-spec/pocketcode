import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createProject, editor, mockProblems } from './helpers';

/**
 * WCAG 2.2 AA checks that axe does not make (Stage 5 accessibility pass). shell.spec.ts runs axe
 * in the light theme; this adds the dark theme, touch targets, keyboard focus, the editor's Tab
 * escape, page titles, text spacing and reduced motion.
 */

// Once a service worker controls the page it fetches /api itself, past the route mocks.
test.use({ serviceWorkers: 'block' });

const SCREENS = [
  '/',
  '/projects',
  '/problems',
  '/problems/sum-of-two',
  '/settings',
  '/privacy',
  '/terms',
  '/login',
  '/signup',
  '/forgot',
];

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('');
}

/** Interactive elements smaller than 44 × 44 px (Blueprint §11; WCAG 2.5.8 asks 24). */
function smallTargets(page: Page) {
  return page.evaluate(() => {
    const sel =
      'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=radio], [tabindex]:not([tabindex="-1"])';
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const style = getComputedStyle(el);
      let r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || style.visibility === 'hidden') continue;
      // Links inside a sentence are exempt (WCAG 2.5.8 "inline").
      if (el.tagName === 'A' && style.display === 'inline' && el.closest('p, li')) continue;
      // The code editor and visually hidden inputs inside a label (segmented controls).
      if (el.classList.contains('cm-content')) continue;
      const label = el.closest('label');
      if (label && ['radio', 'checkbox'].includes((el as HTMLInputElement).type))
        r = label.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) {
        const name = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
        out.push(
          `${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
      }
    }
    return out;
  });
}

test.describe('touch targets', () => {
  test('every control on every screen is at least 44 × 44 px', async ({ page }) => {
    await mockProblems(page);
    const found: Record<string, string[]> = {};
    for (const path of SCREENS) {
      await open(page, path);
      const small = await smallTargets(page);
      if (small.length) found[path] = small;
    }
    await createProject(page, 'Targets');
    const small = await smallTargets(page);
    if (small.length) found.editor = small;
    expect(found).toEqual({});
  });
});

test.describe('dark theme', () => {
  test.use({ colorScheme: 'dark' });
  test('axe passes in the dark theme too', async ({ page }) => {
    await mockProblems(page);
    for (const path of [
      '/',
      '/problems',
      '/problems/sum-of-two',
      '/settings',
      '/privacy',
      '/login',
    ]) {
      await open(page, path);
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(r.violations.map((v) => `${path} ${v.id}`)).toEqual([]);
    }
  });
});

test.describe('keyboard', () => {
  // Hardware keyboards: desktop and tablet. WebKit only tabs to form fields by default.
  test.skip(({ browserName }) => browserName !== 'chromium', 'Tab order is a Chromium check');

  test('every Tab stop shows a focus indicator and is not covered by another element', async ({
    page,
  }) => {
    await mockProblems(page);
    const issues: string[] = [];
    for (const path of SCREENS) {
      await open(page, path);
      await page.locator('body').click({ position: { x: 2, y: 2 } });
      const seen = new Set<Element | string>();
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const s = getComputedStyle(el);
          const ring =
            (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) ||
            (s.boxShadow !== '' && s.boxShadow !== 'none') ||
            // Segmented controls draw the ring on their label.
            getComputedStyle(el.closest('label') ?? el).outlineStyle !== 'none';
          const b = el.getBoundingClientRect();
          const top = document.elementFromPoint(
            b.left + b.width / 2,
            b.top + Math.min(b.height / 2, 10),
          );
          const covered = !!top && top !== el && !el.contains(top) && !top.contains(el);
          const key = `${el.tagName}:${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 40)}`;
          return { key, ring, covered };
        });
        if (!r) continue;
        if (seen.has(r.key)) break;
        seen.add(r.key);
        if (!r.ring) issues.push(`${path}: no focus indicator on ${r.key}`);
        if (r.covered) issues.push(`${path}: ${r.key} is covered`);
      }
      expect(seen.size, `${path} has Tab stops`).toBeGreaterThan(0);
    }
    expect(issues).toEqual([]);
  });

  test('the editor: Tab indents, Escape then Tab leaves, and keyboard focus is outlined', async ({
    page,
  }) => {
    await createProject(page, 'Keys');
    const content = page.locator('.cm-content');
    // Screen readers hear how to leave.
    const hintId = await content.getAttribute('aria-describedby');
    await expect(page.locator(`#${hintId}`)).toHaveText(/Escape, then Tab/);

    await editor(page).click();
    await page.keyboard.press('Tab');
    await expect(content).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    await expect(content).not.toBeFocused();

    // Back in with Shift+Tab: focus arrived by keyboard, so the editor is outlined.
    await page.keyboard.press('Shift+Tab');
    await expect(content).toBeFocused();
    const outline = await page
      .locator('.cm-editor')
      .evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).toBe('solid');
    // A tap clears it again.
    await editor(page).click();
    expect(
      await page.locator('.cm-editor').evaluate((el) => getComputedStyle(el).outlineStyle),
    ).toBe('none');
  });
});

test.describe('navigation', () => {
  test('every screen has a title from its heading, and navigation is announced', async ({
    page,
  }) => {
    await mockProblems(page);
    for (const path of SCREENS) {
      await open(page, path);
      const h1 = (await page.getByRole('heading', { level: 1 }).textContent())!.trim();
      await expect(page).toHaveTitle(h1 === 'PocketCode' ? 'PocketCode' : `${h1} · PocketCode`);
    }
    // A client-side navigation is either announced or moves focus to the new heading.
    await open(page, '/');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Settings' })
      .click();
    await expect(page).toHaveTitle('Settings · PocketCode');
    const heard = await page.evaluate(() => {
      const live = document.querySelector('p[role=status][aria-live=polite].sr-only');
      return {
        live: live?.textContent ?? '',
        focusedHeading: document.activeElement?.tagName === 'H1',
      };
    });
    expect(heard.live === 'Settings · PocketCode' || heard.focusedHeading).toBe(true);
  });
});

test.describe('text spacing and motion', () => {
  test('no horizontal overflow at 320 px with WCAG 1.4.12 text spacing', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await mockProblems(page);
    for (const path of SCREENS) {
      await open(page, path);
      await page.addStyleTag({
        content:
          '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
      });
      const { scroll, width } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: window.innerWidth,
      }));
      expect(scroll, path).toBeLessThanOrEqual(width);
    }
  });

  test.use({ reducedMotion: 'reduce' });
  test('reduced motion turns transitions off', async ({ page }) => {
    await open(page, '/');
    const ms = await page.evaluate(() => {
      const el = document.createElement('div');
      el.style.transition = 'opacity 300ms';
      document.body.appendChild(el);
      const d = getComputedStyle(el).transitionDuration;
      el.remove();
      return parseFloat(d) * (d.endsWith('ms') ? 1 : 1000);
    });
    expect(ms).toBeLessThan(1);
  });
});
