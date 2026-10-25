import { insertBracket } from '@codemirror/autocomplete';
import {
  cursorCharLeft,
  cursorCharRight,
  cursorLineDown,
  cursorLineUp,
  redo,
  undo,
} from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { TOOLBAR_KEY_META, type ToolbarKeyMeta } from './toolbarKeyMeta';

export interface ToolbarKey extends ToolbarKeyMeta {
  run: (view: EditorView) => boolean;
}

/** Inserts like a typed character: brackets/quotes auto-close and closing ones step over. */
export function insertSymbol(view: EditorView, text: string): boolean {
  const bracketTr = text.length === 1 ? insertBracket(view.state, text) : null;
  if (bracketTr) {
    view.dispatch(bracketTr);
  } else {
    view.dispatch(view.state.replaceSelection(text), {
      scrollIntoView: true,
      // 'input.type' lets indentOnInput re-indent after `}` exactly as if it were typed.
      userEvent: 'input.type',
    });
  }
  return true;
}

/** Tab inserts one indent unit of spaces (the editor's tab-size setting), never a raw tab. */
export function insertIndent(view: EditorView): boolean {
  return insertSymbol(view, view.state.facet(indentUnit));
}

const COMMANDS: Record<string, (view: EditorView) => boolean> = {
  tab: insertIndent,
  left: cursorCharLeft,
  right: cursorCharRight,
  up: cursorLineUp,
  down: cursorLineDown,
  undo,
  redo,
};

export const DEFAULT_TOOLBAR_KEYS: readonly ToolbarKey[] = TOOLBAR_KEY_META.map((meta) => ({
  ...meta,
  run: COMMANDS[meta.id] ?? ((view: EditorView) => insertSymbol(view, meta.label)),
}));

/** The keys to show for a saved preference (null = all, in default order; unknown ids ignored). */
export function toolbarKeysFor(ids: readonly string[] | null): readonly ToolbarKey[] {
  if (!ids) return DEFAULT_TOOLBAR_KEYS;
  const byId = new Map(DEFAULT_TOOLBAR_KEYS.map((k) => [k.id, k]));
  return ids.map((id) => byId.get(id)).filter((k): k is ToolbarKey => !!k);
}
