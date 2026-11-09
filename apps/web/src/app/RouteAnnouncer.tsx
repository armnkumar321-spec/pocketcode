import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

const APP = 'PocketCode';
/** How long after a navigation a heading that shows up late is still announced. */
const ANNOUNCE_WINDOW_MS = 4000;

const heading = () => document.querySelector('h1')?.textContent?.trim() ?? '';
const titleFor = (h: string) => (h && h !== APP ? `${h} · ${APP}` : APP);

/**
 * Page titles and navigation for assistive tech (WCAG 2.4.2 page titled, 4.1.3 status messages).
 * Every screen has one h1; it becomes the document title ("Problems · PocketCode") and follows it
 * when it changes later (data loaded, an error after retries, a file renamed).
 * After a client-side navigation, once the new heading is there:
 * - if focus was lost (the link that was activated is gone), focus moves to the h1, which a screen
 *   reader then reads;
 * - otherwise the new title is announced in a polite live region.
 * Never both, so nothing is read twice. The first load moves nothing and announces nothing.
 */
export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [message, setMessage] = useState('');
  const first = useRef(true);
  // Set on navigation, cleared once announced or after the window.
  const pending = useRef<{ until: number } | null>(null);
  const check = useRef<() => void>(() => {});

  useEffect(() => {
    let frame = 0;
    const sync = () => {
      frame = 0;
      const h = heading();
      const title = titleFor(h);
      if (document.title !== title) document.title = title;
      const p = pending.current;
      if (!p || !h) return;
      pending.current = null;
      if (Date.now() > p.until) return;
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected) {
        const h1 = document.querySelector<HTMLElement>('h1');
        if (h1) {
          h1.tabIndex = -1;
          h1.focus({ preventScroll: true });
          return;
        }
      }
      setMessage(title);
    };
    // Coalesced to one check per frame: typing in the editor mutates the DOM constantly.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    check.current = schedule;
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    schedule();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    pending.current = { until: Date.now() + ANNOUNCE_WINDOW_MS };
    // The new screen may already be in the DOM (no mutation left to wake the observer).
    check.current();
  }, [pathname]);

  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
