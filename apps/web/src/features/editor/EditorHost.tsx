import { useEffect, useRef } from 'react';
import { EditorView } from '@codemirror/view';
import { getLanguage } from '@pocketcode/shared';
import type { FileRecord } from '../../data/db';
import { loadLanguage } from './cm-extensions/languages';
import { createEditorState, languageCompartment, wrapCompartment } from './cm-extensions/setup';

export interface EditorHostProps {
  file: FileRecord;
  wordWrap: boolean;
  onReady: (view: EditorView | null) => void;
  onDocChange: () => void;
}

/**
 * Owns one EditorView for its lifetime and swaps in a fresh EditorState when the file changes.
 * (Stage 2 keeps a per-tab EditorState cache so undo history survives tab switches.)
 */
export default function EditorHost({ file, wordWrap, onReady, onDocChange }: EditorHostProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onDocChangeRef = useRef(onDocChange);
  const wordWrapRef = useRef(wordWrap);

  useEffect(() => {
    onDocChangeRef.current = onDocChange;
  }, [onDocChange]);

  useEffect(() => {
    const view = new EditorView({ parent: hostRef.current! });
    viewRef.current = view;
    onReady(view);
    return () => {
      onReady(null);
      view.destroy();
      viewRef.current = null;
    };
  }, [onReady]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.setState(
      createEditorState({
        doc: file.content,
        cursor: file.cursor,
        wordWrap: wordWrapRef.current,
        ariaLabel: `${file.name} code editor`,
        onDocChange: () => onDocChangeRef.current(),
      }),
    );
    view.dispatch({
      effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' }),
    });

    let cancelled = false;
    loadLanguage(getLanguage(file.languageId).editorMode)
      .then((ext) => {
        if (!cancelled) view.dispatch({ effects: languageCompartment.reconfigure(ext) });
      })
      .catch(() => {
        // Highlighting is optional; editing keeps working as plain text.
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    wordWrapRef.current = wordWrap;
    viewRef.current?.dispatch({
      effects: wrapCompartment.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap]);

  return <div ref={hostRef} className="h-full" data-testid="editor-host" />;
}
