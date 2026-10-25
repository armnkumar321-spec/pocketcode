import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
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
const labelExt = (label: string): Extension =>
  EditorView.contentAttributes.of({ 'aria-label': label });

/** Effects that bring an existing state in line with `config` (prefs changed, or a cached tab). */
export function configEffects(config: EditorConfig): StateEffect<unknown>[] {
  return [
    compartments.wrap.reconfigure(wrapExt(config.wordWrap)),
    compartments.indent.reconfigure(indentExt(config.tabSize)),
    compartments.font.reconfigure(fontExt(config.fontSize, config.lineHeight)),
    compartments.label.reconfigure(labelExt(config.ariaLabel)),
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
    compartments.label.of(labelExt(config.ariaLabel)),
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
