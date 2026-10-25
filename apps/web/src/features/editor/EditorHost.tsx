import { useEffect, useRef } from 'react';
import { EditorView } from '@codemirror/view';
import { editorSession } from './editorSession';

/** Mounts the one EditorView; which file it shows is decided by `editorSession.show`. */
export function EditorHost({ className = '' }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = new EditorView({ parent: hostRef.current! });
    editorSession.attach(view);
    return () => {
      void editorSession.detach(view).finally(() => view.destroy());
    };
  }, []);

  return <div ref={hostRef} className={`h-full ${className}`} data-testid="editor-host" />;
}
