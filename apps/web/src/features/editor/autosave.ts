import { AUTOSAVE_DEBOUNCE_MS } from '@pocketcode/shared';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface Autosaver {
  /** Call on every document change; saves after the debounce. */
  schedule(): void;
  /** Save now if anything is pending. Resolves when all queued saves have finished. */
  flush(): Promise<void>;
  /** True when an edit has not been handed to `save` yet. */
  hasPending(): boolean;
  dispose(): void;
}

/**
 * Debounced, serialised saver. `save` reads the latest editor content at call time, so a burst
 * of edits produces one write, and writes never run out of order.
 */
export function createAutosaver(
  save: () => Promise<void>,
  onStatus: (status: SaveStatus) => void = () => {},
  delayMs = AUTOSAVE_DEBOUNCE_MS,
): Autosaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending = false;
  let chain: Promise<void> = Promise.resolve();

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const flush = (): Promise<void> => {
    clearTimer();
    if (!pending) return chain;
    pending = false;
    onStatus('saving');
    chain = chain.then(async () => {
      try {
        await save();
        if (!pending) onStatus('saved');
      } catch {
        // Keep the edit marked unsaved so the next change or flush retries.
        pending = true;
        onStatus('error');
      }
    });
    return chain;
  };

  return {
    schedule() {
      pending = true;
      onStatus('dirty');
      clearTimer();
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    hasPending: () => pending,
    dispose: clearTimer,
  };
}

/**
 * Flush on the events that precede a tab being hidden or killed. `visibilitychange → hidden` is
 * the only one mobile browsers reliably fire; `pagehide` covers desktop navigation and bfcache.
 */
export function flushOnHide(flush: () => Promise<void>): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  const onPageHide = () => void flush();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
  };
}
