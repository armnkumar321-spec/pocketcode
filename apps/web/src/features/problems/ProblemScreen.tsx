import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { LANGUAGES, MAX_SOURCE_BYTES, isLanguageId, type LanguageId } from '@pocketcode/shared';
import type { ProblemDetail } from '@pocketcode/shared/api';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { ApiError, api } from '../../data/api';
import { draftDocId, draftsRepo } from '../../data/draftsRepo';
import { queryKeys } from '../../data/queryClient';
import { copyText } from '../../lib/copyText';
import { errorMessage, isOffline } from '../../lib/errorMessage';
import { MQ, useMediaQuery } from '../../lib/media';
import { useOnline } from '../../lib/useOnline';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { BackIcon, PlayIcon } from '../../ui/icons';
import { IconButton } from '../../ui/IconButton';
import { buttonClass } from '../../ui/styles';
import { ConsolePanel } from '../console/ConsolePanel';
import { ConsoleSheet } from '../console/ConsoleSheet';
import { runCurrent } from '../console/runCurrent';
import { useRunView } from '../console/useRunView';
import { setMe, useMe } from '../auth/session';
import { EditorActionsMenu } from '../editor/EditorActionsMenu';
import { EditorHost } from '../editor/EditorHost';
import { editorSession } from '../editor/editorSession';
import { SymbolToolbar } from '../editor/SymbolToolbar';
import { toolbarKeysFor } from '../editor/toolbarKeys';
import { useEditorSetup } from '../editor/useEditorSetup';
import { usePrefs } from '../../app/prefs';
import { Markdown } from './Markdown';
import { DIFFICULTY_CLASS, DIFFICULTY_LABEL } from './difficulty';
import { VerdictSheet } from './VerdictSheet';

type Tab = 'statement' | 'code' | 'submissions';
const TABS: Tab[] = ['statement', 'code', 'submissions'];

/** /problems/:slug — Statement | Code | Submissions (Blueprint §11), tab kept in the URL. */
export function ProblemScreen() {
  const { slug = '' } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.includes(params.get('tab') as Tab)
    ? (params.get('tab') as Tab)
    : 'statement';
  const setTab = (next: Tab) => setParams({ tab: next }, { replace: true });
  const [restore, setRestore] = useState<{ source: string; languageId: LanguageId } | null>(null);

  const problem = useQuery({ queryKey: queryKeys.problem(slug), queryFn: () => api.problem(slug) });

  if (problem.isError) {
    const notFound = problem.error instanceof ApiError && problem.error.status === 404;
    return (
      <main className="flex-1">
        <EmptyState
          heading
          title={
            notFound
              ? t('problem.notFound')
              : isOffline(problem.error)
                ? t('problems.offline')
                : errorMessage(problem.error, t)
          }
          action={
            <div className="flex flex-col items-center gap-2">
              {notFound ? null : (
                <Button variant="secondary" onClick={() => void problem.refetch()}>
                  {t('problems.retry')}
                </Button>
              )}
              <Link
                to="/problems"
                className="inline-flex min-h-11 items-center text-accent underline"
              >
                {t('problem.back')}
              </Link>
            </div>
          }
        />
      </main>
    );
  }
  const p = problem.data;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="safe-top shrink-0 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-1 px-1">
          <IconButton label={t('problem.back')} onClick={() => navigate('/problems')}>
            <BackIcon />
          </IconButton>
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate text-base font-semibold">{p?.title ?? ''}</h1>
            {p ? (
              <p className="truncate text-xs text-muted">
                <span className={DIFFICULTY_CLASS[p.difficulty]}>
                  {t(DIFFICULTY_LABEL[p.difficulty])}
                </span>
                {p.status
                  ? ` · ${p.status === 'solved' ? `✓ ${t('problems.statusSolved')}` : t('problems.statusAttempted')}`
                  : ''}
              </p>
            ) : null}
          </div>
        </div>
        <div role="tablist" aria-label={t('problem.sections')} className="flex gap-1 px-2 pb-1">
          {TABS.map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`h-11 flex-1 rounded-lg text-sm font-medium ${tab === id ? 'bg-surface-2 text-fg' : 'text-muted'}`}
            >
              {t(`problem.${id}`)}
            </button>
          ))}
        </div>
      </header>

      {!p ? null : tab === 'statement' ? (
        <StatementTab problem={p} onUseAsInput={() => setTab('code')} />
      ) : tab === 'code' ? (
        <CodeTab problem={p} restore={restore} onRestored={() => setRestore(null)} />
      ) : (
        <SubmissionsTab
          slug={slug}
          onRestore={(source, languageId) => {
            setRestore({ source, languageId });
            setTab('code');
          }}
        />
      )}
    </div>
  );
}

function StatementTab({
  problem: p,
  onUseAsInput,
}: {
  problem: ProblemDetail;
  onUseAsInput: () => void;
}) {
  const t = useT();
  const toast = useUiStore((s) => s.toast);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
      <article className="mx-auto flex max-w-3xl flex-col gap-4 p-4" data-testid="statement">
        <p className="text-xs text-muted">
          {t('problem.limits', {
            time: p.timeLimitMs / 1000,
            memory: Math.round(p.memoryLimitKb / 1024),
          })}
          {p.tags.length ? ` · ${p.tags.join(', ')}` : ''}
        </p>
        <Markdown>{p.statementMd}</Markdown>
        {[
          ['problem.input', p.inputFormat],
          ['problem.output', p.outputFormat],
          ['problem.constraints', p.constraintsMd],
        ].map(([label, md]) =>
          md ? (
            <section key={label} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                {t(label as 'problem.input')}
              </h2>
              <Markdown>{md}</Markdown>
            </section>
          ) : null,
        )}
        {p.samples.map((s, i) => (
          <section
            key={s.ordinal}
            className="flex flex-col gap-2 rounded-2xl border border-line p-3"
            data-testid="sample"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{t('problem.sample', { n: i + 1 })}</h2>
              <button
                type="button"
                className={buttonClass('ghost', 'px-2')}
                onClick={() => {
                  useUiStore.getState().setStdin(s.input);
                  toast({ message: t('problem.inputSet', { n: i + 1 }), durationMs: 2500 });
                  onUseAsInput();
                }}
              >
                {t('problem.useAsInput')}
              </button>
            </div>
            {[
              ['problem.input', s.input],
              ['problem.output', s.output],
            ].map(([label, text]) => (
              <div key={label}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs text-muted">{t(label as 'problem.input')}</span>
                  <button
                    type="button"
                    className="h-11 min-w-11 rounded-lg px-2 text-xs text-accent"
                    aria-label={`${t('problem.copy')} ${t(label as 'problem.input')} ${i + 1}`}
                    onClick={async () =>
                      toast({
                        message: (await copyText(text!))
                          ? t('problem.copied')
                          : t('editor.clipboardUnavailable'),
                        durationMs: 1500,
                      })
                    }
                  >
                    {t('problem.copy')}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-surface-2 p-2 font-mono text-sm">
                  {text}
                </pre>
              </div>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}

function CodeTab({
  problem: p,
  restore,
  onRestored,
}: {
  problem: ProblemDetail;
  restore: { source: string; languageId: LanguageId } | null;
  onRestored: () => void;
}) {
  const t = useT();
  const prefs = usePrefs();
  const navigate = useNavigate();
  const me = useMe();
  const online = useOnline();
  const toast = useUiStore((s) => s.toast);
  const consoleOpen = useUiStore((s) => s.consoleOpen);
  const docked = useMediaQuery(MQ.dockedConsole);
  const consoleRight = useMediaQuery(MQ.consoleRight);
  const runView = useRunView();
  const { wordWrap } = useEditorSetup();
  const [lang, setLang] = useState<LanguageId | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reopen the language last used for this problem. A restore picks its own language.
  const activeLang = restore?.languageId ?? lang;
  useEffect(() => {
    let cancelled = false;
    void draftsRepo
      .lastLanguage(p.slug)
      .then((l) => !cancelled && setLang((cur) => cur ?? l ?? 'cpp17'));
    return () => {
      cancelled = true;
    };
  }, [p.slug]);

  // Show this problem's draft for the language; restoring replaces its text as one undoable edit.
  useEffect(() => {
    if (!activeLang) return;
    let cancelled = false;
    void editorSession.show(draftDocId(p.slug, activeLang)).then(() => {
      const view = editorSession.view;
      if (cancelled || !view || !restore) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: restore.source } });
      toast({ message: t('problem.restored'), durationMs: 2000 });
      setLang(restore.languageId);
      onRestored();
    });
    return () => {
      cancelled = true;
    };
  }, [p.slug, activeLang, restore, onRestored, toast, t]);

  const onRun = () => void runCurrent(t);

  const submit = async () => {
    if (!online) return toast({ message: t('editor.needsConnection') });
    if (!me.data) {
      return toast({
        message: t('problem.signInToSubmit'),
        action: {
          label: t('problem.signIn'),
          run: () => navigate(`/login?next=${encodeURIComponent(`/problems/${p.slug}?tab=code`)}`),
        },
      });
    }
    const view = editorSession.view;
    if (!view || !activeLang) return;
    if (new TextEncoder().encode(view.state.doc.toString()).length > MAX_SOURCE_BYTES)
      return toast({ message: t('err.sourceTooLarge') });
    setSubmitting(true);
    try {
      await editorSession.autosaver.flush();
      const { id } = await api.submit(p.slug, {
        languageId: activeLang,
        source: view.state.doc.toString(),
      });
      setSubmissionId(id);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') {
        // The session ended on the server (expired, or signed out elsewhere).
        setMe(null);
        return toast({
          message: errorMessage(err, t, 'submit'),
          action: {
            label: t('problem.signIn'),
            run: () =>
              navigate(`/login?next=${encodeURIComponent(`/problems/${p.slug}?tab=code`)}`),
          },
        });
      }
      toast({ message: errorMessage(err, t, 'submit') });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" role="tabpanel">
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 py-1">
        <label className="sr-only" htmlFor="problem-language">
          {t('problem.language')}
        </label>
        <select
          id="problem-language"
          value={activeLang ?? ''}
          onChange={(e) => isLanguageId(e.target.value) && setLang(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface-2 px-3 text-sm sm:flex-none"
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.displayName}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={onRun} disabled={runView.phase === 'running'}>
          <PlayIcon width={16} height={16} />
          {t('editor.run')}
        </Button>
        <Button onClick={() => void submit()} disabled={submitting || !activeLang}>
          {t('problem.submit')}
        </Button>
        <EditorActionsMenu wordWrap={wordWrap} />
      </div>
      <div className={`flex min-h-0 flex-1 ${docked && !consoleRight ? 'flex-col' : ''}`}>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface">
          <EditorHost />
        </main>
        {docked && consoleOpen ? (
          <ConsolePanel onRun={onRun} side={consoleRight ? 'right' : 'bottom'} />
        ) : null}
      </div>
      <SymbolToolbar
        getView={() => editorSession.view}
        keys={toolbarKeysFor(prefs.editor.toolbarKeys)}
      />
      {!docked ? <ConsoleSheet onRun={onRun} /> : null}
      <VerdictSheet id={submissionId} slug={p.slug} onClose={() => setSubmissionId(null)} />
    </div>
  );
}

function SubmissionsTab({
  slug,
  onRestore,
}: {
  slug: string;
  onRestore: (source: string, languageId: LanguageId) => void;
}) {
  const t = useT();
  const me = useMe();
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({
    queryKey: queryKeys.submissions(slug),
    queryFn: () => api.submissions(slug),
    enabled: !!me.data,
  });

  if (me.isSuccess && !me.data) {
    return (
      <main className="flex-1" role="tabpanel">
        <EmptyState
          title={t('problem.signInToSubmit')}
          action={
            <Link
              to={`/login?next=${encodeURIComponent(`/problems/${slug}?tab=submissions`)}`}
              className={buttonClass()}
            >
              {t('problem.signIn')}
            </Link>
          }
        />
      </main>
    );
  }
  const rows = list.data?.submissions ?? [];
  return (
    <main className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
      <div className="mx-auto max-w-3xl p-4">
        {list.isSuccess && rows.length === 0 ? (
          <EmptyState title={t('problem.noSubmissions')} />
        ) : (
          <ul
            className="divide-y divide-line rounded-2xl border border-line bg-surface"
            data-testid="submission-list"
          >
            {rows.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setOpen(s.id)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
                >
                  <span
                    className={`w-14 shrink-0 font-mono text-sm font-bold ${s.verdict === 'AC' ? 'text-ok' : s.verdict === 'queued' || s.verdict === 'running' ? 'text-muted' : 'text-danger'}`}
                  >
                    {s.verdict}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm">
                      {LANGUAGES.find((l) => l.id === s.languageId)?.displayName} · {s.passed}/
                      {s.total}
                    </span>
                    <span className="block text-xs text-muted">
                      {new Date(s.createdAt).toLocaleString()}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <VerdictSheet
        id={open}
        slug={slug}
        onClose={() => setOpen(null)}
        onRestore={(source, languageId) => {
          setOpen(null);
          onRestore(source, languageId);
        }}
      />
    </main>
  );
}
