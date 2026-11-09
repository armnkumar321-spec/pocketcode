import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  temporarilySetTabFocusMode,
} from '@codemirror/commands';
import {
  bracketMatching,
  codeFolding,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import {
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
  type StateEffect,
} from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  ViewPlugin,
} from '@codemirror/view';
import { createSearchPanel, type SearchLabels } from './searchPanel';
import { editorTheme, syntaxTheme } from './theme';
import { wrapIndent } from './wrapIndent';

export interface EditorConfig {
  wordWrap: boolean;
  tabSize: 2 | 4 | 8;
  fontSize: number;
  lineHeight: number;
  ariaLabel: string;
  /** Read by screen readers with the editor: how Tab works and how to leave. */
  keysHint: string;
}

const compartments = {
  language: new Compartment(),
  wrap: new Compartment(),
  indent: new Compartment(),
  font: new Compartment(),
  label: new Compartment(),
};
export const languageCompartment = compartments.language;

const wrapExt = (on: boolean): Extension => (on ? [EditorView.lineWrapping, wrapIndent] : []);
const indentExt = (tabSize: number): Extension => [
  EditorState.tabSize.of(tabSize),
  indentUnit.of(' '.repeat(tabSize)),
];
const fontExt = (fontSize: number, lineHeight: number): Extension =>
  EditorView.theme({
    '&': { fontSize: `${fontSize}px` },
    '.cm-scroller': { lineHeight: String(lineHeight) },
  });
const HINT_ID = 'pc-editor-keys-hint';
/** The editor's name plus a description of its keys (WCAG 2.1.2: Tab indents, so say how to leave). */
const labelExt = (label: string, hint: string): Extension => [
  EditorView.contentAttributes.of({ 'aria-label': label, 'aria-describedby': HINT_ID }),
  ViewPlugin.define((view) => {
    const el = document.createElement('span');
    el.id = HINT_ID;
    el.className = 'sr-only';
    el.textContent = hint;
    view.dom.appendChild(el);
    return { destroy: () => el.remove() };
  }),
];

/** Effects that bring an existing state in line with `config` (prefs changed, or a cached tab). */
export function configEffects(config: EditorConfig): StateEffect<unknown>[] {
  return [
    compartments.wrap.reconfigure(wrapExt(config.wordWrap)),
    compartments.indent.reconfigure(indentExt(config.tabSize)),
    compartments.font.reconfigure(fontExt(config.fontSize, config.lineHeight)),
    compartments.label.reconfigure(labelExt(config.ariaLabel, config.keysHint)),
  ];
}

let searchLabels: SearchLabels | null = null;
/** The find panel is built by CodeMirror on demand, so it reads the current locale's labels here. */
export function setSearchLabels(labels: SearchLabels): void {
  searchLabels = labels;
}

/**
 * The editor deliberately omits `drawSelection()`: on touch devices we rely on the browser's
 * native caret and selection handles (Blueprint §11).
 */
export function baseExtensions(config: EditorConfig, onDocChange: () => void): Extension[] {
  return [
    lineNumbers(),
    codeFolding(),
    foldGutter(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({
      top: true,
      createPanel: (view) => createSearchPanel(view, searchLabels ?? defaultSearchLabels),
    }),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      // Tab indents, so Escape (once nothing else uses it) lets the next Tab leave the editor.
      // Without this a keyboard user cannot get out (WCAG 2.1.2). Ctrl-M / Alt-Shift-M toggles it.
      { key: 'Escape', run: temporarilySetTabFocusMode },
      indentWithTab,
    ]),
    EditorView.contentAttributes.of({
      autocapitalize: 'off',
      autocorrect: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
      writingsuggestions: 'false',
      translate: 'no',
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onDocChange();
    }),
    editorTheme,
    syntaxTheme,
    compartments.language.of([]),
    compartments.wrap.of(wrapExt(config.wordWrap)),
    compartments.indent.of(indentExt(config.tabSize)),
    compartments.font.of(fontExt(config.fontSize, config.lineHeight)),
    compartments.label.of(labelExt(config.ariaLabel, config.keysHint)),
  ];
}

export function createEditorState(opts: {
  doc: string;
  cursor: number;
  config: EditorConfig;
  onDocChange: () => void;
}): EditorState {
  return EditorState.create({
    doc: opts.doc,
    selection: EditorSelection.cursor(Math.min(Math.max(opts.cursor, 0), opts.doc.length)),
    extensions: baseExtensions(opts.config, opts.onDocChange),
  });
}

const defaultSearchLabels: SearchLabels = {
  find: 'Find',
  replace: 'Replace with',
  next: 'Next match',
  prev: 'Previous match',
  replaceOne: 'Replace',
  replaceAll: 'All',
  matchCase: 'Match case',
  toggleReplace: 'Show replace',
  close: 'Close search',
  count: (n, total) => `${n} of ${total}`,
  none: 'No matches',
};
