import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useT } from '../../app/prefs';
import { useUiStore, type ConsoleTab } from '../../app/uiStore';
import type { MessageKey } from '../../i18n';
import { CloseIcon, PlayIcon } from '../../ui/icons';

const TABS: { id: ConsoleTab; label: MessageKey }[] = [
  { id: 'input', label: 'console.input' },
  { id: 'output', label: 'console.output' },
  { id: 'errors', label: 'console.errors' },
];

/**
 * Tabs Input / Output / Errors plus Run and Close. Shared by the phone sheet and the docked
 * panel; `closeButton` lets the sheet use its own Drawer.Close.
 */
export function ConsoleBody({
  onRun,
  closeButton,
}: {
  onRun: () => void;
  closeButton: (icon: ReactNode) => ReactNode;
}) {
  const t = useT();
  const tab = useUiStore((s) => s.consoleTab);
  const setTab = useUiStore((s) => s.setConsoleTab);
  const stdin = useUiStore((s) => s.stdin);
  const setStdin = useUiStore((s) => s.setStdin);
  const run = useUiStore((s) => s.run);
  const tabRefs = useRef<Partial<Record<ConsoleTab, HTMLButtonElement | null>>>({});

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex((x) => x.id === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!;
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const result = run.status === 'done' ? run.result : null;
  const errorText = result ? [result.compileOutput, result.stderr].filter(Boolean).join('\n') : '';

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-2">
        <div
          role="tablist"
          aria-label={t('console.title')}
          className="flex min-w-0 flex-1 gap-1"
          onKeyDown={onTabKey}
        >
          {TABS.map((x) => (
            <button
              key={x.id}
              ref={(el) => {
                tabRefs.current[x.id] = el;
              }}
              role="tab"
              id={`console-tab-${x.id}`}
              aria-selected={tab === x.id}
              aria-controls={`console-panel-${x.id}`}
              tabIndex={tab === x.id ? 0 : -1}
              onClick={() => setTab(x.id)}
              className={`h-11 shrink-0 rounded-lg px-2.5 text-sm font-medium ${tab === x.id ? 'bg-surface-2 text-fg' : 'text-muted'}`}
            >
              {t(x.label)}
              {x.id === 'errors' && errorText ? (
                <span
                  className="ml-1 inline-block size-2 rounded-full bg-danger"
                  role="img"
                  aria-label={t('console.hasErrors')}
                />
              ) : null}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={run.status === 'running'}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg disabled:opacity-60"
        >
          <PlayIcon width={16} height={16} />
          {t('editor.run')}
        </button>
        {closeButton(<CloseIcon />)}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3" data-vaul-no-drag>
        {tab === 'input' && (
          <div
            role="tabpanel"
            id="console-panel-input"
            aria-labelledby="console-tab-input"
            className="flex h-full flex-col"
          >
            <label htmlFor="stdin" className="mb-1 block text-xs text-muted">
              {t('console.stdin')}
            </label>
            <textarea
              id="stdin"
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('console.stdinPlaceholder')}
              className="min-h-24 w-full flex-1 resize-none rounded-lg border border-line bg-surface-2 p-2 font-mono text-base text-fg"
            />
          </div>
        )}
        {tab === 'output' && (
          <div role="tabpanel" id="console-panel-output" aria-labelledby="console-tab-output">
            {run.status === 'idle' && <p className="text-sm text-muted">{t('console.idle')}</p>}
            {run.status === 'running' && (
              <p className="text-sm text-muted">{t('console.running')}</p>
            )}
            {result && (
              <>
                <p className="mb-2 text-xs text-muted">
                  {t(result.outcome === 'ok' ? 'console.finished' : 'console.failed')} ·{' '}
                  {t('console.exit', { code: result.exitCode })} · ~{result.timeMs} ms ·{' '}
                  {t('console.mock')}
                </p>
                <pre
                  className="whitespace-pre-wrap break-words font-mono text-sm"
                  data-testid="stdout"
                >
                  {result.stdout || t('console.noOutput')}
                </pre>
              </>
            )}
          </div>
        )}
        {tab === 'errors' && (
          <div role="tabpanel" id="console-panel-errors" aria-labelledby="console-tab-errors">
            {errorText ? (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm text-danger">
                {errorText}
              </pre>
            ) : (
              <p className="text-sm text-muted">{t('console.noErrors')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
