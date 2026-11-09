/**
 * Records how focus last moved: `data-focus-source="keyboard"` on <html> after Tab, "pointer"
 * after a tap or click. CSS uses it where `:focus-visible` cannot help (CodeMirror's
 * contenteditable always matches it).
 */
export function trackFocusSource(): void {
  const root = document.documentElement;
  const set = (v: 'keyboard' | 'pointer') => {
    if (root.dataset.focusSource !== v) root.dataset.focusSource = v;
  };
  document.addEventListener('keydown', (e) => e.key === 'Tab' && set('keyboard'), true);
  document.addEventListener('pointerdown', () => set('pointer'), true);
}
