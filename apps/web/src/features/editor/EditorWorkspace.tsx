import { useCallback, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { FileRecord } from '../../data/db';
import EditorHost from './EditorHost';
import { editorSession } from './editorSession';
import { SymbolToolbar } from './SymbolToolbar';

/**
 * Editor plus its symbol toolbar, loaded as one lazy chunk so CodeMirror stays out of the shell
 * bundle (Blueprint §2: shell < 200 KB gz).
 */
export default function EditorWorkspace({
  file,
  wordWrap,
}: {
  file: FileRecord;
  wordWrap: boolean;
}) {
  const [view, setView] = useState<EditorView | null>(null);

  const onReady = useCallback((v: EditorView | null) => {
    editorSession.view = v;
    setView(v);
  }, []);

  const onDocChange = useCallback(() => editorSession.autosaver.schedule(), []);

  return (
    <>
      <main className="relative min-h-0 flex-1 overflow-hidden bg-surface">
        <EditorHost file={file} wordWrap={wordWrap} onReady={onReady} onDocChange={onDocChange} />
      </main>
      <SymbolToolbar view={view} />
    </>
  );
}
