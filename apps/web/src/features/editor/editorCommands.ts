import { selectAll, selectLine } from '@codemirror/commands';
import { foldAll, unfoldAll } from '@codemirror/language';
import { openSearchPanel } from '@codemirror/search';
import { EditorView } from '@codemirror/view';

export type ClipboardResult = 'ok' | 'unavailable';

/** Toolbar-overflow actions (Blueprint §11: select line / select all / copy / paste, folding). */
export const editorCommands = {
  find: (view: EditorView) => openSearchPanel(view),
  selectAll: (view: EditorView) => {
    view.focus();
    return selectAll(view);
  },
  selectLine: (view: EditorView) => {
    view.focus();
    return selectLine(view);
  },
  foldAll: (view: EditorView) => foldAll(view),
  unfoldAll: (view: EditorView) => unfoldAll(view),

  /**
   * Moves the cursor to a 1-based line (and column), centred, and focuses the editor.
   * Focus comes first: an unfocused CodeMirror doesn't write the DOM selection, so focusing
   * afterwards would let the browser restore its old caret and CodeMirror would adopt it.
   */
  goTo(view: EditorView, line: number, col: number | null = null) {
    view.focus();
    const doc = view.state.doc;
    const target = doc.line(Math.min(Math.max(line, 1), doc.lines));
    const pos = target.from + Math.min(Math.max((col ?? 1) - 1, 0), target.length);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
  },

  async copy(view: EditorView): Promise<ClipboardResult> {
    const { from, to } = view.state.selection.main;
    const text = from === to ? view.state.doc.lineAt(from).text : view.state.sliceDoc(from, to);
    if (!navigator.clipboard?.writeText) return 'unavailable';
    try {
      await navigator.clipboard.writeText(text);
      return 'ok';
    } catch {
      return 'unavailable';
    }
  },

  async paste(view: EditorView): Promise<ClipboardResult> {
    if (!navigator.clipboard?.readText) return 'unavailable';
    try {
      const text = await navigator.clipboard.readText();
      view.dispatch(view.state.replaceSelection(text), {
        scrollIntoView: true,
        userEvent: 'input.paste',
      });
      view.focus();
      return 'ok';
    } catch {
      return 'unavailable';
    }
  },
};
