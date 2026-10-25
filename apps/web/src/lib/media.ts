/** Phones wrap by default to avoid horizontal scrolling; desktops do not (Blueprint §11). */
export function defaultWordWrap(): boolean {
  return window.matchMedia('(max-width: 899px), (pointer: coarse)').matches;
}
