import { useRef, type KeyboardEvent } from 'react';
import { Drawer } from 'vaul';
import { CONSOLE_SNAP_POINTS, useUiStore, type ConsoleTab } from '../../app/uiStore';

const TABS: { id: ConsoleTab; label: string }[] = [
  { id: 'input', label: 'Input' },
  { id: 'output', label: 'Output' },
  { id: 'errors', label: 'Errors' },
];

/** Sheet height as a share of the viewport; the content box is this tall. */
const SHEET_HEIGHT = 0.96;

/**
 * Bottom sheet with Input / Output / Errors tabs, snapping to 40% and 90% (Blueprint §6).
 * Modal: tapping the editor above it closes it. (Vaul 1.1.2's `modal={false}` still traps focus
 * and disables pointer events when `open` is controlled, so non-modal is not an option here.)
 */
export function RunConsole({ onRun }: { onRun: () => void }) {
  const open = useUiStore((s) => s.consoleOpen);
  const setOpen = useUiStore((s) => s.setConsoleOpen);
  const snap = useUiStore((s) => s.consoleSnap);
  const setSnap = useUiStore((s) => s.setConsoleSnap);
  const tab = useUiStore((s) => s.consoleTab);
  const setTab = useUiStore((s) => s.setConsoleTab);
  const stdin = useUiStore((s) => s.stdin);
  const setStdin = useUiStore((s) => s.setStdin);
  const run = useUiStore((s) => s.run);
  const tabRefs = useRef<Record<ConsoleTab, HTMLButtonElement | null>>({
    input: null,
    output: null,
    errors: null,
  });

  const snapFraction = typeof snap === 'number' ? snap : CONSOLE_SNAP_POINTS[0];
  // The part of the sheet above the bottom edge of the screen at the current snap point.
  const visibleHeight = `calc(${SHEET_HEIGHT * 100}dvh - ${(1 - snapFraction) * 100}dvh)`;

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!;
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const result = run.status === 'done' ? run.result : null;
  const errorText = result ? [result.compileOutput, result.stderr].filter(Boolean).join('\n') : '';

  return (
    <Drawer.Root
      open={open}
      onOpenChange={setOpen}
      snapPoints={[...CONSOLE_SNAP_POINTS]}
      activeSnapPoint={snap}
      setActiveSnapPoint={setSnap}
    >
      <Drawer.Portal>
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-2xl border-t border-line bg-surface text-fg shadow-2xl outline-none"
          style={{ height: `${SHEET_HEIGHT * 100}dvh` }}
          data-testid="run-console"
        >
          <div className="flex flex-col" style={{ height: visibleHeight }}>
            <Drawer.Handle className="mx-auto my-2 !h-1.5 !w-10 shrink-0 rounded-full !bg-line" />
            <Drawer.Title className="sr-only">Run console</Drawer.Title>
            <div className="flex shrink-0 items-center gap-1 px-2">
              <div
                role="tablist"
                aria-label="Console"
                className="flex flex-1 gap-1"
                onKeyDown={onTabKey}
              >
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    ref={(el) => {
                      tabRefs.current[t.id] = el;
                    }}
                    role="tab"
                    id={`console-tab-${t.id}`}
                    aria-selected={tab === t.id}
                    aria-controls={`console-panel-${t.id}`}
                    tabIndex={tab === t.id ? 0 : -1}
                    onClick={() => setTab(t.id)}
                    className={`h-11 rounded-lg px-2.5 text-sm font-medium ${
                      tab === t.id ? 'bg-surface-2 text-fg' : 'text-muted'
                    }`}
                  >
                    {t.label}
                    {t.id === 'errors' && errorText ? (
                      <span
                        className="ml-1 inline-block size-2 rounded-full bg-danger"
                        aria-label="has errors"
                      />
                    ) : null}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onRun}
                disabled={run.status === 'running'}
                className="h-11 whitespace-nowrap rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg disabled:opacity-60"
              >
                {run.status === 'running' ? 'Running…' : '↻ Run'}
              </button>
              <Drawer.Close
                className="size-11 rounded-lg text-xl text-muted"
                aria-label="Close console"
              >
                ×
              </Drawer.Close>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3" data-vaul-no-drag>
              {tab === 'input' && (
                <div
                  role="tabpanel"
                  id="console-panel-input"
                  aria-labelledby="console-tab-input"
                  className="h-full"
                >
                  <label htmlFor="stdin" className="mb-1 block text-xs text-muted">
                    Standard input
                  </label>
                  <textarea
                    id="stdin"
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="e.g. 2 3"
                    className="h-[calc(100%-1.5rem)] min-h-24 w-full resize-none rounded-lg border border-line bg-surface-2 p-2 font-mono text-base text-fg"
                  />
                </div>
              )}
              {tab === 'output' && (
                <div role="tabpanel" id="console-panel-output" aria-labelledby="console-tab-output">
                  {run.status === 'idle' && (
                    <p className="text-sm text-muted">Tap Run to see output here.</p>
                  )}
                  {run.status === 'running' && (
                    <p className="text-sm text-muted">Running (mock)…</p>
                  )}
                  {result && (
                    <>
                      <p className="mb-2 text-xs text-muted">
                        {result.outcome === 'ok' ? 'Finished' : 'Failed'} · exit {result.exitCode} ·
                        ~{result.timeMs} ms · mock
                      </p>
                      <pre
                        className="whitespace-pre-wrap break-words font-mono text-sm"
                        data-testid="stdout"
                      >
                        {result.stdout || '(no output)'}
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
                    <p className="text-sm text-muted">No errors.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
