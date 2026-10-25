import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { Compartment, EditorSelection, EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { editorTheme, syntaxTheme } from './theme';

export const languageCompartment = new Compartment();
export const wrapCompartment = new Compartment();

export interface EditorStateOptions {
  doc: string;
  cursor: number;
  wordWrap: boolean;
  ariaLabel: string;
  onDocChange: () => void;
}

/**
 * The editor deliberately omits `drawSelection()`: on touch devices we rely on the browser's
 * native caret and selection handles (Blueprint §11).
 */
export function baseExtensions(opts: Omit<EditorStateOptions, 'doc' | 'cursor'>): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    indentUnit.of('    '),
    EditorState.tabSize.of(4),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
    EditorView.contentAttributes.of({
      autocapitalize: 'off',
      autocorrect: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
      writingsuggestions: 'false',
      translate: 'no',
      'aria-label': opts.ariaLabel,
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) opts.onDocChange();
    }),
    editorTheme,
    syntaxTheme,
    languageCompartment.of([]),
    wrapCompartment.of(opts.wordWrap ? EditorView.lineWrapping : []),
  ];
}

export function createEditorState(opts: EditorStateOptions): EditorState {
  return EditorState.create({
    doc: opts.doc,
    selection: EditorSelection.cursor(Math.min(Math.max(opts.cursor, 0), opts.doc.length)),
    extensions: baseExtensions(opts),
  });
}
