import type { EditorView } from '@codemirror/view';
import { useUiStore } from '../../app/uiStore';
import type { FileRecord } from '../../data/db';
import { filesRepo as defaultFilesRepo, type FilesRepo } from '../../data/filesRepo';
import { journal as defaultJournal, type Journal } from '../../data/journal';
import { createAutosaver } from './autosave';

class SaveRefusedError extends Error {}

/**
 * The live editor view, the file it shows, and the autosaver that writes one to the other.
 * Kept outside React so saving never depends on render timing.
 */
export function createEditorSession(
  filesRepo: FilesRepo = defaultFilesRepo,
  journal: Journal = defaultJournal,
) {
  let view: EditorView | null = null;
  let file: FileRecord | null = null;

  const autosaver = createAutosaver(
    async () => {
      if (!view || !file) return;
      const fileId = file.id;
      const startedAt = Date.now();
      const res = await filesRepo.saveContent(
        fileId,
        view.state.doc.toString(),
        view.state.selection.main.head,
        startedAt,
      );
      if (res.ok) journal.settle(fileId, startedAt);
      else {
        if (res.reason === 'too_large') useUiStore.getState().setSaveStatus('too_large');
        throw new SaveRefusedError(res.reason);
      }
    },
    (status) => {
      // Keep the more specific "too large" message instead of the generic error.
      if (status === 'error' && useUiStore.getState().saveStatus === 'too_large') return;
      useUiStore.getState().setSaveStatus(status);
    },
  );

  return {
    autosaver,
    /**
     * Synchronously journal unsaved text, then start the async save. Called when the page is
     * being hidden or unloaded, where the IndexedDB write alone may not commit.
     */
    flushForHide(): Promise<void> {
      if (autosaver.hasPending() && view && file) {
        journal.write({
          fileId: file.id,
          content: view.state.doc.toString(),
          cursor: view.state.selection.main.head,
          at: Date.now(),
        });
      }
      return autosaver.flush();
    },
    get view() {
      return view;
    },
    set view(v: EditorView | null) {
      view = v;
    },
    get file() {
      return file;
    },
    set file(f: FileRecord | null) {
      file = f;
    },
  };
}

export const editorSession = createEditorSession();
