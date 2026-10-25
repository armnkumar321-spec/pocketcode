import { useRef, type PointerEvent } from 'react';

const LONG_PRESS_MS = 500;
const MOVE_CANCEL_PX = 10;

/**
 * Long-press for touch (iOS never fires `contextmenu` on long-press). Spread the returned
 * handlers on the element. A long press suppresses the click that follows it.
 */
export function useLongPress(onLongPress: () => void) {
  const state = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    if (state.current) clearTimeout(state.current.timer);
    state.current = null;
  };

  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      fired.current = false;
      cancel();
      state.current = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          fired.current = true;
          state.current = null;
          onLongPress();
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove: (e: PointerEvent) => {
      const s = state.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE_CANCEL_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      if (!fired.current) {
        cancel();
        fired.current = true;
        onLongPress();
      }
    },
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}
