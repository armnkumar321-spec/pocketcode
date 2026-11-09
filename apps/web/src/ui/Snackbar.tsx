import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useUiStore } from '../app/uiStore';
import { useT } from '../app/prefs';

/**
 * One snackbar at a time, above the nav/toolbar, announced politely (Blueprint §11). Portalled to
 * <body>: the fixed app shell is its own stacking context and would keep it under open sheets.
 */
export function SnackbarHost() {
  const toast = useUiStore((s) => s.toasts[0]);
  const dismiss = useUiStore((s) => s.dismissToast);
  const t = useT();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[var(--z-toast)] flex justify-center px-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 5.5rem)' }}
    >
      {toast ? (
        <div className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-2 rounded-xl bg-fg py-1 pl-4 pr-1 text-sm text-bg shadow-lg">
          <span className="flex-1 py-2" data-testid="snackbar">
            {toast.message}
          </span>
          {toast.action ? (
            <button
              type="button"
              className="h-11 rounded-lg px-3 font-semibold text-bg underline-offset-2 hover:underline"
              onClick={() => {
                toast.action!.run();
                dismiss(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          ) : (
            <button
              type="button"
              className="h-11 min-w-11 rounded-lg px-3 text-bg"
              aria-label={t('common.dismiss')}
              onClick={() => dismiss(toast.id)}
            >
              ×
            </button>
          )}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
