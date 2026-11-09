import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { getLanguage } from '@pocketcode/shared';
import { useUiStore } from '../../app/uiStore';
import type { DocStore, EditorDoc } from '../../data/docStore';
import { DRAFT_PREFIX, draftsRepo } from '../../data/draftsRepo';
import { filesRepo as defaultFilesRepo } from '../../data/filesRepo';
import { journal as defaultJournal, type Journal } from '../../data/journal';
import { onRemoteChange } from '../../lib/syncHooks';
import { createAutosaver } from './autosave';
import { loadLanguage } from './cm-extensions/languages';
import {
  configEffects,
  createEditorState,
  languageCompartment,
  type EditorConfig,
} from './cm-extensions/setup';

class SaveRefusedError extends Error {}

/** Tabs whose EditorState (undo history, selection) is kept in memory. */
const STATE_CACHE_LIMIT = 8;

export type SessionConfig = Omit<EditorConfig, 'ariaLabel'> & {
  label: (fileName: string) => string;
};

/**
 * The single live EditorView, the file it shows, and the autosaver that writes one to the other.
 * Kept outside React so saving never depends on render timing (Blueprint §6 EditorHost).
 */
export function createEditorSession(
  files: DocStore = defaultFilesRepo,
  drafts: DocStore = draftsRepo.docs,
  journal: Journal = defaultJournal,
) {
  // Problem drafts and project files share the editor; each lives in its own table.
  const storeFor = (id: string): DocStore => (id.startsWith(DRAFT_PREFIX) ? drafts : files);
  let view: EditorView | null = null;
  let file: EditorDoc | null = null;
  let config: SessionConfig = {
    wordWrap: true,
    tabSize: 4,
    fontSize: 16,
    lineHeight: 1.55,
    label: (name) => name,
    keysHint: '',
  };
  const cache = new Map<
    string,
    { state: EditorState; scrollTop: number; rev: number | undefined }
  >();
  let chain: Promise<unknown> = Promise.resolve();
  /** True while the session itself replaces the text (not a user edit, so no autosave). */
  let applyingRemote = false;

  const autosaver = createAutosaver(
    async () => {
      if (!view || !file) return;
      const fileId = file.id;
      const startedAt = Date.now();
      const res = await storeFor(fileId).saveContent(
        fileId,
        view.state.doc.toString(),
        view.state.selection.main.head,
        startedAt,
        file.remoteRev,
      );
      if (res.ok) journal.settle(fileId, startedAt);
      else {
        if (res.error === 'too_large') useUiStore.getState().setSaveStatus('too_large');
        throw new SaveRefusedError(res.error);
      }
    },
    (status) => {
      // Keep the more specific "too large" message instead of the generic error.
      if (status === 'error' && useUiStore.getState().saveStatus === 'too_large') return;
      useUiStore.getState().setSaveStatus(status);
    },
  );
  const onDocChange = () => {
    if (!applyingRemote) autosaver.schedule();
  };

  const editorConfig = (f: EditorDoc): EditorConfig => ({
    ...config,
    ariaLabel: config.label(f.name),
  });

  /** Remembers the outgoing tab's state in memory and its cursor/scroll on disk. */
  const stash = () => {
    if (!view || !file) return;
    const scrollTop = view.scrollDOM.scrollTop;
    cache.delete(file.id);
    cache.set(file.id, { state: view.state, scrollTop, rev: file.remoteRev });
    while (cache.size > STATE_CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    void storeFor(file.id).saveViewState(file.id, view.state.selection.main.head, scrollTop);
  };

  const applyLanguage = (v: EditorView, f: EditorDoc) => {
    if (!f.languageId) {
      v.dispatch({ effects: languageCompartment.reconfigure([]) });
      return;
    }
    const fileId = f.id;
    loadLanguage(getLanguage(f.languageId).editorMode)
      .then((ext) => {
        if (view === v && file?.id === fileId)
          v.dispatch({ effects: languageCompartment.reconfigure(ext) });
      })
      .catch(() => {
        // Highlighting is optional; editing keeps working as plain text.
      });
  };

  const doShow = async (fileId: string): Promise<EditorDoc | null> => {
    if (!view) return null;
    if (file?.id === fileId) return file;
    await autosaver.flush();
    stash();
    const next = await storeFor(fileId).get(fileId);
    const v = view;
    if (!v) return null;
    if (!next) {
      file = null;
      return null;
    }
    // A cached state from before a pull would save old text over the new: start fresh instead.
    const hit = cache.get(fileId);
    const cached = hit && hit.rev === next.remoteRev ? hit : undefined;
    file = next;
    useUiStore.getState().setSaveStatus('idle');
    v.setState(
      cached?.state ??
        createEditorState({
          doc: next.content,
          cursor: next.cursor,
          config: editorConfig(next),
          onDocChange,
        }),
    );
    v.dispatch({ effects: configEffects(editorConfig(next)) });
    applyLanguage(v, next);
    const scrollTop = cached?.scrollTop ?? next.scrollTop;
    if (scrollTop > 0) requestAnimationFrame(() => (v.scrollDOM.scrollTop = scrollTop));
    else
      v.dispatch({
        effects: EditorView.scrollIntoView(v.state.selection.main.head, { y: 'center' }),
      });
    return next;
  };

  /**
   * Stored text changed under the editor (pull, resolved conflict). Cached states are dropped; the
   * shown file adopts the stored text once no edit is pending. A pending edit is saved with the old
   * `remoteRev` and so becomes a conflict instead (filesRepo.saveContent).
   */
  const doRemoteChanged = async (ids: string[]) => {
    for (const id of ids) if (file?.id !== id) cache.delete(id);
    const shown = file;
    if (!view || !shown || !ids.includes(shown.id)) return;
    await autosaver.flush();
    const next = await storeFor(shown.id).get(shown.id);
    const v = view;
    if (!v || !next || file?.id !== shown.id || autosaver.hasPending()) return;
    file = { ...file, name: next.name, languageId: next.languageId, remoteRev: next.remoteRev };
    const current = v.state.doc.toString();
    if (current === next.content) return;
    applyingRemote = true;
    try {
      v.dispatch({
        changes: { from: 0, to: current.length, insert: next.content },
        selection: { anchor: Math.min(v.state.selection.main.head, next.content.length) },
      });
    } finally {
      applyingRemote = false;
    }
  };

  return {
    autosaver,
    get view() {
      return view;
    },
    get file() {
      return file;
    },

    attach(v: EditorView) {
      view = v;
    },

    /** Leaving the editor: save everything, keep cached states for when the user comes back. */
    async detach(v: EditorView) {
      if (view !== v) return;
      await autosaver.flush();
      // A new view may have attached while we waited (StrictMode remounts, quick re-entry).
      if (view !== v) return;
      stash();
      view = null;
      file = null;
    },

    /** Shows a file, reusing its cached EditorState if it was open before. Calls are serialised. */
    show(fileId: string): Promise<EditorDoc | null> {
      const run = chain.then(() => doShow(fileId));
      chain = run.catch(() => {});
      return run;
    },

    /** The file record changed elsewhere (rename): refresh label and language, keep the text. */
    updateFile(next: EditorDoc) {
      if (!file || file.id !== next.id || !view) return;
      const renamed = next.name !== file.name || next.languageId !== file.languageId;
      file = { ...file, name: next.name, languageId: next.languageId };
      if (renamed) {
        view.dispatch({ effects: configEffects(editorConfig(file)) });
        applyLanguage(view, file);
      }
    },

    remoteChanged(ids: string[]): Promise<void> {
      const run = chain.then(() => doRemoteChanged(ids));
      chain = run.catch(() => {});
      return run;
    },

    /** Drop a deleted file's cached state. */
    forget(fileId: string) {
      cache.delete(fileId);
      if (file?.id === fileId) file = null;
    },

    configure(next: SessionConfig) {
      config = next;
      if (view && file) view.dispatch({ effects: configEffects(editorConfig(file)) });
    },

    /**
     * Synchronously journal unsaved text, then start the async save. Called when the page is
     * being hidden or unloaded, where the IndexedDB write alone may not commit (ADR 0001).
     */
    flushForHide(): Promise<void> {
      if (view && file) {
        if (autosaver.hasPending()) {
          journal.write({
            fileId: file.id,
            content: view.state.doc.toString(),
            cursor: view.state.selection.main.head,
            at: Date.now(),
          });
        }
        void storeFor(file.id).saveViewState(
          file.id,
          view.state.selection.main.head,
          view.scrollDOM.scrollTop,
        );
      }
      return autosaver.flush();
    },
  };
}

export type EditorSession = ReturnType<typeof createEditorSession>;
export const editorSession = createEditorSession();
onRemoteChange((ids) => editorSession.remoteChanged(ids));
