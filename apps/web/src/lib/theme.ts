import type { ThemePref } from '@pocketcode/shared';

/** Boot cache so the first paint has the right theme; prefs in IndexedDB stay the source of truth. */
export const THEME_CACHE_KEY = 'pocketcode:theme';

const THEME_COLORS = { light: '#ffffff', dark: '#0f172a' } as const;

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(pref: ThemePref): void {
  const resolved = resolveTheme(pref);
  document.documentElement.dataset.theme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved]);
  try {
    localStorage.setItem(THEME_CACHE_KEY, pref);
  } catch {
    // Private mode: the next boot just starts from the system theme.
  }
}

/** Keeps a "system" theme in step with the OS setting. */
export function watchSystemTheme(pref: ThemePref): () => void {
  if (pref !== 'system') return () => {};
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => applyTheme('system');
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}
