import { useSyncExternalStore } from 'react';

/** Layout breakpoints (Blueprint §12), by layout need rather than device. */
export const MQ = {
  /** Rail instead of bottom nav. */
  rail: '(min-width: 600px)',
  /** Persistent file tree pane next to the editor. */
  treePane: '(min-width: 900px)',
  /** Console docked as a panel instead of a bottom sheet. */
  dockedConsole: '(min-width: 900px), (min-width: 640px) and (orientation: landscape)',
  /** Console docked on the right (otherwise at the bottom). */
  consoleRight:
    '(min-width: 1280px), (max-width: 899px) and (min-width: 640px) and (orientation: landscape)',
  phone: '(max-width: 599px)',
} as const;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Phones wrap by default to avoid horizontal scrolling; desktops do not (Blueprint §11). */
export function defaultWordWrap(): boolean {
  return window.matchMedia('(max-width: 899px), (pointer: coarse)').matches;
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}
