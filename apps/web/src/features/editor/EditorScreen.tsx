import { useCallback, useEffect, useMemo, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Drawer } from 'vaul';
import { getLanguage } from '@pocketcode/shared';
import { usePrefs, useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import type { FileRecord } from '../../data/db';
import { filesRepo } from '../../data/filesRepo';
import { useLiveQuery } from '../../data/live';
import { metaRepo } from '../../data/metaRepo';
import { prefsRepo } from '../../data/prefsRepo';
import { projectsRepo } from '../../data/projectsRepo';
import { tabsRepo } from '../../data/tabsRepo';
import { downloadText } from '../../lib/download';
import { registerFlush } from '../../lib/flushRegistry';
import { MQ, defaultWordWrap, useMediaQuery } from '../../lib/media';
import { useOnline } from '../../lib/useOnline';
import { EmptyState } from '../../ui/EmptyState';
import { BackIcon, MoreIcon, PlayIcon, SidebarIcon, FolderIcon } from '../../ui/icons';
import { IconButton } from '../../ui/IconButton';
import { Menu } from '../../ui/Menu';
import { SaveIndicator } from '../../ui/SaveIndicator';
import { ConsolePanel } from '../console/ConsolePanel';
import { ConsoleSheet } from '../console/ConsoleSheet';
import { runCurrent } from '../console/runCurrent';
import { useRunView } from '../console/useRunView';
import { queryClient } from '../../data/queryClient';
import { flushOnHide } from './autosave';
import { setSearchLabels } from './cm-extensions/setup';
import { editorCommands } from './editorCommands';
import { EditorHost } from './EditorHost';
import { editorSession } from './editorSession';
import { FilesPanel } from './FilesPanel';
import { FileTabs } from './FileTabs';
import { SymbolToolbar } from './SymbolToolbar';
import { toolbarKeysFor } from './toolbarKeys';

/** /projects/:projectId[/files/:fileId]: the editor. The URL is the home of "which file". */
export function EditorScreen() {
  const { projectId = '', fileId } = useParams();
  const navigate = useNavigate();
  const t = useT();
  const prefs = usePrefs();
  const online = useOnline();
  const treePane = useMediaQuery(MQ.treePane);
  const docked = useMediaQuery(MQ.dockedConsole);
  const consoleRight = useMediaQuery(MQ.consoleRight);
  const showRail = useMediaQuery(MQ.rail);

  const project = useLiveQuery(
    () => projectsRepo.get(projectId).then((p) => p ?? null),
    [projectId],
  );
  const files = useLiveQuery(() => filesRepo.listByProject(projectId), [projectId]);
  const tabs = useLiveQuery(() => tabsRepo.openFiles(projectId), [projectId]);
  const [loaded, setShown] = useState<FileRecord | null>(null);
  // Only the file the URL names counts as shown (a stale result for an old URL is ignored).
  const shown = fileId && loaded?.id === fileId ? loaded : null;

  const consoleOpen = useUiStore((s) => s.consoleOpen);
  const runView = useRunView();
  const drawerOpen = useUiStore((s) => s.filesDrawerOpen);
  const setDrawerOpen = useUiStore((s) => s.setFilesDrawerOpen);
  const treePaneOpen = useUiStore((s) => s.treePaneOpen);
  const setTreePaneOpen = useUiStore((s) => s.setTreePaneOpen);
  const toast = useUiStore((s) => s.toast);

  const fileUrl = useCallback((id: string) => `/projects/${projectId}/files/${id}`, [projectId]);
  const wordWrap = prefs.editor.wordWrap ?? defaultWordWrap();

  // Editor config follows prefs and locale.
  useEffect(() => {
    editorSession.configure({
      wordWrap,
      tabSize: prefs.editor.tabSize,
      fontSize: prefs.editor.fontSize,
      lineHeight: prefs.editor.lineHeight,
      label: (name) => t('editor.codeEditor', { name }),
    });
    setSearchLabels({
      find: t('search.find'),
      replace: t('search.replace'),
      next: t('search.next'),
      prev: t('search.prev'),
      replaceOne: t('search.replaceOne'),
      replaceAll: t('search.replaceAll'),
      matchCase: t('search.matchCase'),
      toggleReplace: t('search.toggleReplace'),
      close: t('search.close'),
      count: (n, total) => t('search.count', { n, total }),
      none: t('search.none'),
    });
  }, [wordWrap, prefs.editor.tabSize, prefs.editor.fontSize, prefs.editor.lineHeight, t]);

  useEffect(() => {
    const stopHide = flushOnHide(editorSession.flushForHide);
    const stopRegistry = registerFlush(editorSession.flushForHide);
    return () => {
      stopHide();
      stopRegistry();
    };
  }, []);

  // No file in the URL: go to the last active tab, else the first file.
  useEffect(() => {
    if (fileId || !files) return;
    let cancelled = false;
    void tabsRepo.activeFileId(projectId).then((active) => {
      const target = active ?? files.find((f) => f.kind === 'file')?.id;
      if (!cancelled && target) navigate(fileUrl(target), { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [fileId, files, projectId, navigate, fileUrl]);

  // Show the URL's file. EditorHost (a child) has attached its view by the time this runs.
  useEffect(() => {
    if (!fileId) return;
    let cancelled = false;
    void editorSession.show(fileId).then((f) => {
      if (cancelled) return;
      setShown(f);
      if (f) {
        void tabsRepo.open(projectId, f.id);
        void metaRepo.setLastOpened({ projectId, fileId: f.id });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fileId, projectId]);

  // Renames reach the open editor without reloading its text.
  const shownRecord = useMemo(() => files?.find((f) => f.id === shown?.id), [files, shown?.id]);
  useEffect(() => {
    if (shownRecord) editorSession.updateFile(shownRecord);
  }, [shownRecord]);

  const moveOffDeleted = async (ids: string[]) => {
    if (!fileId || !ids.includes(fileId)) return;
    const next = await tabsRepo.activeFileId(projectId);
    navigate(next ? fileUrl(next) : `/projects/${projectId}`, { replace: true });
  };

  const closeTab = async (id: string) => {
    const next = await tabsRepo.close(id);
    if (id === fileId) navigate(next ? fileUrl(next) : `/projects/${projectId}`, { replace: true });
  };

  const openFile = (id: string) => {
    setDrawerOpen(false);
    navigate(fileUrl(id), { replace: true });
  };

  const withView = (fn: (v: NonNullable<typeof editorSession.view>) => unknown) => () => {
    const v = editorSession.view;
    if (v) void fn(v);
  };

  const clipboard = (op: 'copy' | 'paste') =>
    withView(async (v) => {
      const res = await editorCommands[op](v);
      if (res === 'unavailable') toast({ message: t('editor.clipboardUnavailable') });
      else if (op === 'copy') toast({ message: t('editor.copied'), durationMs: 1500 });
    });

  if (project === null) {
    return (
      <main className="flex-1">
        <EmptyState
          title={t('editor.notFound')}
          action={
            <Link className="text-accent underline" to="/projects">
              {t('nav.projects')}
            </Link>
          }
        />
      </main>
    );
  }

  // The live record, so a rename shows up at once; `shown` is the snapshot taken when it opened.
  const current = shownRecord ?? shown;
  const languageName = current
    ? current.languageId
      ? getLanguage(current.languageId).displayName
      : t('editor.plainText')
    : '';
  const filesPanel = files ? (
    <FilesPanel
      projectId={projectId}
      files={files}
      activeId={fileId}
      onOpen={openFile}
      onDeleted={(ids) => void moveOffDeleted(ids)}
    />
  ) : null;
  const onRun = () => void runCurrent(t);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="safe-top shrink-0 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-1 px-1">
          {!showRail ? (
            <IconButton label={t('editor.toProjects')} onClick={() => navigate('/projects')}>
              <BackIcon />
            </IconButton>
          ) : null}
          {treePane ? (
            <IconButton
              label={treePaneOpen ? t('files.hide') : t('files.show')}
              aria-pressed={treePaneOpen}
              onClick={() => setTreePaneOpen(!treePaneOpen)}
            >
              <SidebarIcon />
            </IconButton>
          ) : (
            <IconButton label={t('files.show')} onClick={() => setDrawerOpen(true)}>
              <FolderIcon />
            </IconButton>
          )}
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate font-mono text-sm font-semibold" data-testid="file-name">
              {current?.name ?? project?.name ?? ''}
              <DirtyDot />
            </h1>
            <SaveIndicator prefix={[project?.name, languageName].filter(Boolean).join(' · ')} />
          </div>
          <button
            type="button"
            onClick={onRun}
            disabled={!shown || runView.phase === 'running'}
            aria-label={
              online ? t('editor.run') : `${t('editor.run')}: ${t('editor.needsConnection')}`
            }
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold disabled:opacity-60 ${
              online ? 'bg-accent text-accent-fg' : 'border border-line text-muted'
            }`}
          >
            <PlayIcon width={16} height={16} />
            {online ? t('editor.run') : t('editor.needsConnection')}
          </button>
          <Menu
            restoreFocus={false}
            trigger={
              <IconButton label={t('common.more')} disabled={!shown}>
                <MoreIcon />
              </IconButton>
            }
            items={[
              { label: t('editor.find'), onSelect: withView(editorCommands.find) },
              { label: t('editor.selectAll'), onSelect: withView(editorCommands.selectAll) },
              { label: t('editor.selectLine'), onSelect: withView(editorCommands.selectLine) },
              { label: t('editor.copy'), onSelect: clipboard('copy') },
              { label: t('editor.paste'), onSelect: clipboard('paste') },
              { label: t('editor.foldAll'), onSelect: withView(editorCommands.foldAll) },
              { label: t('editor.unfoldAll'), onSelect: withView(editorCommands.unfoldAll) },
              {
                label: t('editor.wordWrap'),
                checked: wordWrap,
                onSelect: () => void prefsRepo.update({ editor: { wordWrap: !wordWrap } }),
              },
              {
                label: t('editor.download'),
                onSelect: withView(
                  (v) => current && downloadText(current.name, v.state.doc.toString()),
                ),
              },
            ]}
          />
        </div>
      </header>

      <FileTabs
        projectId={projectId}
        files={tabs ?? []}
        activeId={fileId}
        onClose={(id) => void closeTab(id)}
      />

      <div className={`flex min-h-0 flex-1 ${docked && !consoleRight ? 'flex-col' : ''}`}>
        <div className="flex min-h-0 min-w-0 flex-1">
          {treePane && treePaneOpen ? (
            <aside
              className="w-64 shrink-0 border-r border-line bg-surface"
              aria-label={t('files.title')}
            >
              {filesPanel}
            </aside>
          ) : null}
          <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface">
            <EditorHost className={shown ? '' : 'invisible'} />
            {!shown && files ? (
              <div className="absolute inset-0 bg-surface">
                <EmptyState title={t('editor.noFile')} body={t('editor.noFileHint')} />
              </div>
            ) : null}
          </main>
        </div>
        {docked && consoleOpen ? (
          <ConsolePanel onRun={onRun} side={consoleRight ? 'right' : 'bottom'} />
        ) : null}
      </div>

      {shown ? (
        <SymbolToolbar
          getView={() => editorSession.view}
          keys={toolbarKeysFor(prefs.editor.toolbarKeys)}
        />
      ) : null}
      {!docked ? <ConsoleSheet onRun={onRun} /> : null}

      {!treePane ? (
        <Drawer.Root direction="left" open={drawerOpen} onOpenChange={setDrawerOpen}>
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
            <Drawer.Content
              aria-describedby={undefined}
              className="safe-top fixed inset-y-0 left-0 z-50 flex w-[min(20rem,85vw)] flex-col bg-surface text-fg outline-none"
              data-testid="files-drawer"
            >
              <Drawer.Title className="sr-only">{t('files.title')}</Drawer.Title>
              {filesPanel}
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {runView.phase === 'running'
          ? t('announce.running')
          : runView.phase === 'done'
            ? t(runView.result?.outcome === 'ok' ? 'announce.finished' : 'announce.failed')
            : ''}
      </p>
    </div>
  );
}

/** The routed component: server state (runs) needs the query client, loaded with this chunk. */
export function EditorRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <EditorScreen />
    </QueryClientProvider>
  );
}

/** The unsaved dot subscribes on its own so typing re-renders only this span. */
function DirtyDot() {
  const dirty = useUiStore((s) => s.saveStatus === 'dirty' || s.saveStatus === 'saving');
  return dirty ? (
    <span className="ml-1 text-accent" aria-hidden>
      ●
    </span>
  ) : null;
}
