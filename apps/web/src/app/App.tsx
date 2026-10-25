import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { LANGUAGES, isLanguageId, type LanguageId } from '@pocketcode/shared';
import type { FileRecord } from '../data/db';
import { filesRepo } from '../data/filesRepo';
import { journal } from '../data/journal';
import { metaRepo } from '../data/metaRepo';
import { defaultWordWrap } from '../lib/media';
import { RunConsole } from '../features/console/RunConsole';
import { mockRun } from '../features/console/mockRun';
import { flushOnHide } from '../features/editor/autosave';
import { editorSession } from '../features/editor/editorSession';
import { useUiStore } from './uiStore';

const EditorWorkspace = lazy(() => import('../features/editor/EditorWorkspace'));

const { autosaver } = editorSession;

export function App() {
  const [file, setFile] = useState<FileRecord | null>(null);
  const [wordWrap, setWordWrap] = useState(defaultWordWrap);
  const [loadError, setLoadError] = useState<string | null>(null);
  const saveStatus = useUiStore((s) => s.saveStatus);
  const run = useUiStore((s) => s.run);

  useEffect(() => {
    const stop = flushOnHide(editorSession.flushForHide);
    return () => {
      stop();
      void autosaver.flush();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Text journalled while the last page was unloading goes into IndexedDB before anything opens.
      await filesRepo.recoverFromJournal(journal);
      const [lang, wrap] = await Promise.all([metaRepo.getLastLanguage(), metaRepo.getWordWrap()]);
      const opened = await filesRepo.openScratch(lang ?? 'cpp17');
      if (cancelled) return;
      if (wrap !== null) setWordWrap(wrap);
      editorSession.file = opened;
      setFile(opened);
    })().catch((err: unknown) => {
      setLoadError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const switchLanguage = async (languageId: LanguageId) => {
    await autosaver.flush();
    const next = await filesRepo.openScratch(languageId);
    await metaRepo.setLastLanguage(languageId);
    editorSession.file = next;
    setFile(next);
    useUiStore.getState().setSaveStatus('idle');
  };

  const toggleWrap = () => {
    const next = !wordWrap;
    setWordWrap(next);
    void metaRepo.setWordWrap(next);
  };

  const onRun = async () => {
    const { view: v, file: f } = editorSession;
    if (!v || !f) return;
    void autosaver.flush();
    const ui = useUiStore.getState();
    ui.setConsoleOpen(true);
    ui.setConsoleTab('output');
    ui.setRun({ status: 'running' });
    const result = await mockRun({
      languageId: f.languageId,
      fileName: f.name,
      source: v.state.doc.toString(),
      stdin: ui.stdin,
    });
    useUiStore.getState().setRun({ status: 'done', result });
    if (result.outcome === 'compile_error') useUiStore.getState().setConsoleTab('errors');
  };

  const runAnnouncement =
    run.status === 'running'
      ? 'Running'
      : run.status === 'done'
        ? run.result.outcome === 'ok'
          ? 'Run finished'
          : 'Run failed with errors'
        : '';

  return (
    <div className="app-shell bg-bg text-fg">
      <header className="safe-top shrink-0 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-1.5 px-2">
          <div className="min-w-0 flex-1 pl-1">
            <h1 className="truncate font-mono text-sm font-semibold" data-testid="file-name">
              {file?.name ?? 'PocketCode'}
              {saveStatus === 'dirty' || saveStatus === 'saving' ? (
                <span className="ml-1 text-accent" aria-hidden>
                  ●
                </span>
              ) : null}
            </h1>
            <p className="truncate text-xs text-muted" role="status" data-testid="save-status">
              {saveLabel(saveStatus)}
            </p>
          </div>
          <label className="sr-only" htmlFor="language">
            Language
          </label>
          <select
            id="language"
            value={file?.languageId ?? 'cpp17'}
            disabled={!file}
            onChange={(e) => {
              if (isLanguageId(e.target.value)) void switchLanguage(e.target.value);
            }}
            className="h-11 max-w-24 shrink-0 rounded-full border border-line bg-surface-2 px-2 text-sm"
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.displayName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleWrap}
            aria-pressed={wordWrap}
            aria-label="Word wrap"
            title="Word wrap"
            className={`size-11 shrink-0 rounded-full text-lg ${wordWrap ? 'bg-surface-2 text-accent' : 'text-muted'}`}
          >
            ↩
          </button>
          <button
            type="button"
            onClick={() => void onRun()}
            disabled={!file || run.status === 'running'}
            className="h-11 shrink-0 whitespace-nowrap rounded-full bg-accent px-3 text-sm font-semibold text-accent-fg disabled:opacity-60"
          >
            ▶ Run
          </button>
        </div>
      </header>

      {loadError ? (
        <Placeholder>
          <span className="text-danger" role="alert">
            Could not open local storage: {loadError}
          </span>
        </Placeholder>
      ) : file ? (
        <Suspense fallback={<Placeholder>Loading editor…</Placeholder>}>
          <EditorWorkspace file={file} wordWrap={wordWrap} />
        </Suspense>
      ) : (
        <Placeholder>Opening your code…</Placeholder>
      )}

      <RunConsole onRun={() => void onRun()} />
      <p className="sr-only" aria-live="polite">
        {runAnnouncement}
      </p>
    </div>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-0 flex-1 bg-surface p-4 text-sm text-muted">
      <p>{children}</p>
    </main>
  );
}

function saveLabel(status: ReturnType<typeof useUiStore.getState>['saveStatus']): string {
  switch (status) {
    case 'idle':
    case 'saved':
      return 'Saved on device';
    case 'dirty':
    case 'saving':
      return 'Saving…';
    case 'error':
      return 'Save failed, will retry';
    case 'too_large':
      return 'Not saved: file over 256 KB';
  }
}
