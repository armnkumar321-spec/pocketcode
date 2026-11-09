import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

const APP = 'PocketCode';
/** Checks after a navigation: screens that load data (a problem) fill their heading late. */
const CHECKS_MS = [0, 300, 1200];

const heading = () => document.querySelector('h1')?.textContent?.trim() ?? '';

/**
 * Page titles and navigation for assistive tech (WCAG 2.4.2 page titled, 4.1.3 status messages).
 * Every screen has one h1; it becomes the document title ("Problems · PocketCode"). After a
 * client-side navigation:
 * - if focus was lost (the link that was activated is gone), focus moves to the h1, which a screen
 *   reader then reads;
 * - otherwise the new title is announced in a polite live region.
 * Never both, so nothing is read twice. The first load moves nothing and announces nothing.
 */
export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [message, setMessage] = useState('');
  const first = useRef(true);

  useEffect(() => {
    const isFirst = first.current;
    first.current = false;
    let announced = false;
    const timers = CHECKS_MS.map((ms) =>
      window.setTimeout(() => {
        const h = heading();
        document.title = h && h !== APP ? `${h} · ${APP}` : APP;
        if (isFirst || announced || !h) return;
        announced = true;
        const active = document.activeElement;
        if (!active || active === document.body || !active.isConnected) {
          const h1 = document.querySelector<HTMLElement>('h1');
          if (h1) {
            h1.tabIndex = -1;
            h1.focus({ preventScroll: true });
            return;
          }
        }
        setMessage(document.title);
      }, ms),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [pathname]);

  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
