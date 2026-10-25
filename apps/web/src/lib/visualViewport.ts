/**
 * Mirrors window.visualViewport into CSS variables (--vv-height, --vv-offset-top) and a
 * data-keyboard attribute on <html>. Writes CSS directly instead of React state so keyboard
 * animation does not re-render the tree.
 */
export function trackVisualViewport(root: HTMLElement = document.documentElement): () => void {
  const vv = window.visualViewport;
  // Tallest height seen at the current width: the "keyboard closed" baseline.
  let baseline = 0;
  let baselineWidth = 0;
  let frame = 0;

  const apply = () => {
    frame = 0;
    // While pinch-zoomed the visual viewport is not about the keyboard; leave the layout alone.
    if (vv && vv.scale > 1.01) return;
    const height = vv?.height ?? window.innerHeight;
    const width = vv?.width ?? window.innerWidth;
    const offsetTop = vv?.offsetTop ?? 0;

    if (Math.abs(width - baselineWidth) > 1) {
      baselineWidth = width;
      baseline = 0;
    }
    baseline = Math.max(baseline, height);

    root.style.setProperty('--vv-height', `${Math.round(height)}px`);
    root.style.setProperty('--vv-offset-top', `${Math.round(offsetTop)}px`);
    root.dataset.keyboard = isKeyboardOpen(height, baseline) ? 'open' : 'closed';
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(apply);
  };

  apply();
  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);

  return () => {
    if (frame) cancelAnimationFrame(frame);
    vv?.removeEventListener('resize', schedule);
    vv?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('orientationchange', schedule);
  };
}

/** A viewport that lost more than a quarter of its height at the same width has a keyboard up. */
export function isKeyboardOpen(height: number, baseline: number): boolean {
  return baseline > 0 && height < baseline * 0.75;
}
