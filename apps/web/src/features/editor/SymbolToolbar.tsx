import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { EditorView } from '@codemirror/view';
import { DEFAULT_TOOLBAR_KEYS, type ToolbarKey } from './toolbarKeys';

const MOVE_CANCEL_PX = 10;
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 60;

interface Press {
  pointerId: number;
  x: number;
  y: number;
  fired: boolean;
  delay?: ReturnType<typeof setTimeout>;
  interval?: ReturnType<typeof setInterval>;
}

/**
 * A scrollable row of symbol keys pinned above the on-screen keyboard.
 *
 * Focus: `pointerdown` (and the legacy `mousedown`) are cancelled so the editor never loses focus
 * and the keyboard stays open. The key fires on `pointerup` rather than `pointerdown`, so a swipe
 * that scrolls the row (which ends in `pointercancel`) does not insert anything.
 */
export function SymbolToolbar({
  getView,
  keys = DEFAULT_TOOLBAR_KEYS,
}: {
  /** Read at press time, so the toolbar never holds a stale view. */
  getView: () => EditorView | null;
  keys?: readonly ToolbarKey[];
}) {
  const press = useRef<Press | null>(null);

  const fire = (key: ToolbarKey) => {
    const view = getView();
    if (view) key.run(view);
  };

  const endPress = () => {
    const p = press.current;
    if (p?.delay) clearTimeout(p.delay);
    if (p?.interval) clearInterval(p.interval);
    press.current = null;
  };

  useEffect(() => endPress, []);

  const onPointerDown = (key: ToolbarKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    endPress();
    const p: Press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
    if (key.repeat) {
      p.delay = setTimeout(() => {
        p.fired = true;
        fire(key);
        p.interval = setInterval(() => fire(key), REPEAT_INTERVAL_MS);
      }, REPEAT_DELAY_MS);
    }
    press.current = p;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) endPress();
  };

  const onPointerUp = (key: ToolbarKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (!p.fired) fire(key);
    endPress();
  };

  return (
    <div
      role="toolbar"
      aria-label="Symbols"
      aria-orientation="horizontal"
      className="safe-bottom shrink-0 border-t border-line bg-surface-2"
    >
      <div className="no-scrollbar flex overflow-x-auto overscroll-x-contain [touch-action:pan-x]">
        {keys.map((key) => (
          <button
            key={key.id}
            type="button"
            aria-label={key.ariaLabel}
            data-key={key.id}
            className="h-11 min-w-11 shrink-0 select-none px-2 font-mono text-[17px] text-fg active:bg-line"
            onPointerDown={onPointerDown(key)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp(key)}
            onPointerCancel={endPress}
            onMouseDown={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            // Keyboard activation (Enter/Space) produces a click with detail 0; pointer taps are
            // already handled above, so ignore their synthetic clicks.
            onClick={(e) => {
              if (e.detail === 0) fire(key);
            }}
          >
            {key.label}
          </button>
        ))}
      </div>
    </div>
  );
}
