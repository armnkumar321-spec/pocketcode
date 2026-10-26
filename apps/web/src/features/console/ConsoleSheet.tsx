import { Drawer } from 'vaul';
import { useT } from '../../app/prefs';
import { CONSOLE_SNAP_POINTS, useUiStore } from '../../app/uiStore';
import { ConsoleBody } from './ConsoleBody';

/** Sheet height as a share of the viewport; the content box is this tall. */
const SHEET_HEIGHT = 0.96;

/**
 * Phone console: bottom sheet snapping to 40% and 90% (Blueprint §6). Modal: tapping the editor
 * above it closes it. (Vaul 1.1.2's `modal={false}` still traps focus and disables pointer events
 * when `open` is controlled, so non-modal is not an option here.)
 */
export function ConsoleSheet({ onRun }: { onRun: () => void }) {
  const t = useT();
  const open = useUiStore((s) => s.consoleOpen);
  const setOpen = useUiStore((s) => s.setConsoleOpen);
  const snap = useUiStore((s) => s.consoleSnap);
  const setSnap = useUiStore((s) => s.setConsoleSnap);

  const snapFraction = typeof snap === 'number' ? snap : CONSOLE_SNAP_POINTS[0];
  // The part of the sheet above the bottom edge of the screen at the current snap point.
  const visibleHeight = `calc(${SHEET_HEIGHT * 100}dvh - ${(1 - snapFraction) * 100}dvh)`;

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
          className="fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-[var(--radius-sheet)] border-t border-line bg-surface text-fg shadow-2xl outline-none"
          style={{ height: `${SHEET_HEIGHT * 100}dvh` }}
          data-testid="run-console"
          // Focus goes wherever the user went (e.g. a jumped-to line), not back to the Run button.
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <div className="flex flex-col" style={{ height: visibleHeight }}>
            <Drawer.Handle className="mx-auto my-2 !h-1.5 !w-10 shrink-0 rounded-full !bg-line" />
            <Drawer.Title className="sr-only">{t('console.title')}</Drawer.Title>
            <ConsoleBody
              onRun={onRun}
              // An error location was tapped: get the sheet out of the way of that line.
              onJump={() => setOpen(false)}
              closeButton={(icon) => (
                <Drawer.Close
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted"
                  aria-label={t('console.close')}
                >
                  {icon}
                </Drawer.Close>
              )}
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
