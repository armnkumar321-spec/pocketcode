/** Toolbar key ids and labels, without CodeMirror, so Settings can list them cheaply. */
export interface ToolbarKeyMeta {
  id: string;
  label: string;
  ariaLabel: string;
  /** Repeats while held (arrow keys). */
  repeat?: boolean;
}

const symbol = (text: string, ariaLabel: string): ToolbarKeyMeta => ({
  id: text,
  label: text,
  ariaLabel,
});

export const TOOLBAR_KEY_META: readonly ToolbarKeyMeta[] = [
  // The accessible name must contain the visible word "Tab" (WCAG 2.5.3 Label in Name).
  { id: 'tab', label: 'Tab', ariaLabel: 'Tab' },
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
  { id: 'left', label: '←', ariaLabel: 'Move cursor left', repeat: true },
  { id: 'right', label: '→', ariaLabel: 'Move cursor right', repeat: true },
  { id: 'up', label: '↑', ariaLabel: 'Move cursor up', repeat: true },
  { id: 'down', label: '↓', ariaLabel: 'Move cursor down', repeat: true },
  { id: 'undo', label: '↶', ariaLabel: 'Undo' },
  { id: 'redo', label: '↷', ariaLabel: 'Redo' },
];

export const DEFAULT_TOOLBAR_KEY_IDS: readonly string[] = TOOLBAR_KEY_META.map((k) => k.id);
