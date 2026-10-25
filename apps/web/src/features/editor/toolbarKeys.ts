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

export interface ToolbarKey {
  id: string;
  label: string;
  ariaLabel: string;
  /** Repeats while held (arrow keys). */
  repeat?: boolean;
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

/** Tab inserts one indent unit of spaces (the editor's indent setting), never a raw tab. */
export function insertIndent(view: EditorView): boolean {
  return insertSymbol(view, view.state.facet(indentUnit));
}

const symbol = (text: string, ariaLabel: string): ToolbarKey => ({
  id: text,
  label: text,
  ariaLabel,
  run: (view) => insertSymbol(view, text),
});

export const DEFAULT_TOOLBAR_KEYS: readonly ToolbarKey[] = [
  { id: 'tab', label: 'Tab', ariaLabel: 'Insert indent', run: insertIndent },
  symbol('(', 'Open parenthesis'),
  symbol(')', 'Close parenthesis'),
  symbol('{', 'Open brace'),
  symbol('}', 'Close brace'),
  symbol('[', 'Open bracket'),
  symbol(']', 'Close bracket'),
  symbol(';', 'Semicolon'),
  symbol('<', 'Less than'),
  symbol('>', 'Greater than'),
  symbol('=', 'Equals'),
  symbol('"', 'Double quote'),
  symbol("'", 'Single quote'),
  symbol('&', 'Ampersand'),
  symbol('|', 'Pipe'),
  symbol('!', 'Exclamation mark'),
  symbol('+', 'Plus'),
  symbol('-', 'Minus'),
  symbol('*', 'Asterisk'),
  symbol('/', 'Slash'),
  symbol('%', 'Percent'),
  symbol('_', 'Underscore'),
  symbol(':', 'Colon'),
  { id: 'left', label: '←', ariaLabel: 'Move cursor left', repeat: true, run: cursorCharLeft },
  { id: 'right', label: '→', ariaLabel: 'Move cursor right', repeat: true, run: cursorCharRight },
  { id: 'up', label: '↑', ariaLabel: 'Move cursor up', repeat: true, run: cursorLineUp },
  { id: 'down', label: '↓', ariaLabel: 'Move cursor down', repeat: true, run: cursorLineDown },
  { id: 'undo', label: '↶', ariaLabel: 'Undo', run: undo },
  { id: 'redo', label: '↷', ariaLabel: 'Redo', run: redo },
];
