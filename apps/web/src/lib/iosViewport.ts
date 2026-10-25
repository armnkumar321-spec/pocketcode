import { isIOS } from './media';

const FOCUS_ZOOM_BELOW_PX = 16;

/**
 * iOS Safari zooms the page when a focused editable's font is under 16 px, which the editor
 * font-size setting allows. Only then, and only on iOS, `maximum-scale=1` is added: it stops the
 * focus zoom while iOS still honours pinch-zoom. At the default 16 px the viewport stays untouched
 * (no `maximum-scale`, which accessibility checkers rightly flag elsewhere).
 */
export function syncIOSFocusZoom(editorFontSize: number): void {
  if (!isIOS()) return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  const base = meta.content.replace(/,\s*maximum-scale=[^,]*/, '');
  meta.content = editorFontSize < FOCUS_ZOOM_BELOW_PX ? `${base}, maximum-scale=1` : base;
}
