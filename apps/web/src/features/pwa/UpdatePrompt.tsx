import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { flushAll } from '../../lib/flushRegistry';
import { Button } from '../../ui/Button';

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * "New version — Reload" instead of a silent reload, so nobody loses a buffer (Blueprint §14).
 * Reloading flushes unsaved editor text first.
 */
export function UpdatePrompt() {
  const t = useT();
  const toast = useUiStore((s) => s.toast);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), UPDATE_CHECK_MS);
    },
  });

  // "Works offline" waits for the user's next tap or key. A toast that appears by itself seconds
  // after the first visit becomes the page's largest paint (LCP) and is easy to miss anyway.
  useEffect(() => {
    if (!offlineReady) return;
    const show = () => {
      toast({ message: t('pwa.offlineReady') });
      setOfflineReady(false);
    };
    const opts = { once: true, capture: true } as const;
    window.addEventListener('pointerdown', show, opts);
    window.addEventListener('keydown', show, opts);
    return () => {
      window.removeEventListener('pointerdown', show, opts);
      window.removeEventListener('keydown', show, opts);
    };
  }, [offlineReady, setOfflineReady, toast, t]);

  if (!needRefresh) return null;
  return createPortal(
    <div
      role="alert"
      className="safe-top fixed inset-x-0 top-0 z-[var(--z-toast)] flex justify-center px-3 pt-2"
      data-testid="update-prompt"
    >
      <div className="flex w-full max-w-md items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-4 pr-1 text-sm shadow-lg">
        <span className="flex-1">{t('pwa.update')}</span>
        <Button variant="ghost" onClick={() => setNeedRefresh(false)}>
          {t('common.dismiss')}
        </Button>
        <Button
          onClick={async () => {
            await flushAll();
            await updateServiceWorker(true);
          }}
        >
          {t('common.reload')}
        </Button>
      </div>
    </div>,
    document.body,
  );
}
