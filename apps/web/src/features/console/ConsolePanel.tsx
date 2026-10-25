import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { ConsoleBody } from './ConsoleBody';

/** Wide screens and landscape: the console docks beside or below the editor instead of a sheet. */
export function ConsolePanel({ onRun, side }: { onRun: () => void; side: 'right' | 'bottom' }) {
  const t = useT();
  const setOpen = useUiStore((s) => s.setConsoleOpen);
  return (
    <section
      aria-label={t('console.title')}
      data-testid="run-console"
      className={`flex shrink-0 flex-col bg-surface pt-1 ${
        side === 'right'
          ? 'w-[min(26rem,45%)] border-l border-line'
          : 'h-[38%] min-h-44 border-t border-line'
      }`}
    >
      <ConsoleBody
        onRun={onRun}
        closeButton={(icon) => (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t('console.close')}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted"
          >
            {icon}
          </button>
        )}
      />
    </section>
  );
}
