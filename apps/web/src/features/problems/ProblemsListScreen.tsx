import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useT } from '../../app/prefs';
import { api } from '../../data/api';
import { queryKeys } from '../../data/queryClient';
import { errorMessage, isOffline } from '../../lib/errorMessage';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { inputClass } from '../../ui/styles';
import { useMe } from '../auth/session';
import { DIFFICULTY_CLASS, DIFFICULTY_LABEL } from './difficulty';

/** The problem list. Filters live in the URL (Blueprint §13), so back/forward and links keep them. */
export function ProblemsListScreen() {
  const t = useT();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const filters = {
    q: params.get('q') ?? undefined,
    difficulty: params.get('difficulty') ?? undefined,
    tags: params.get('tags') ?? undefined,
    status: me.data ? (params.get('status') ?? undefined) : undefined,
  };

  const setFilter = (name: string, value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );

  // Debounced search (each keystroke would otherwise be a request).
  useEffect(() => {
    const id = setTimeout(() => {
      if ((params.get('q') ?? '') !== search.trim()) setFilter('q', search.trim() || undefined);
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const tags = useQuery({ queryKey: queryKeys.tags, queryFn: api.tags, staleTime: 10 * 60_000 });
  const progress = useQuery({
    queryKey: queryKeys.progress,
    queryFn: api.progress,
    enabled: !!me.data,
  });
  const list = useInfiniteQuery({
    queryKey: queryKeys.problems(filters),
    queryFn: ({ pageParam }) => api.problems({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const problems = list.data?.pages.flatMap((p) => p.problems) ?? [];

  return (
    <>
      <ScreenHeader
        title={t('problems.title')}
        actions={
          progress.data ? (
            <span className="text-sm text-muted" data-testid="solved-count">
              {t('problems.solvedCount', { n: progress.data.solved })}
            </span>
          ) : null
        }
      />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('problems.search')}
            aria-label={t('problems.search')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={inputClass}
          />
          <div className="flex flex-wrap gap-2">
            <div
              role="group"
              aria-label={t('problems.difficulty')}
              className="flex rounded-full border border-line bg-surface-2 p-0.5"
            >
              {(['', 'easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d || 'all'}
                  type="button"
                  aria-pressed={(filters.difficulty ?? '') === d}
                  onClick={() => setFilter('difficulty', d || undefined)}
                  className={`h-11 min-w-11 rounded-full px-3 text-sm ${
                    (filters.difficulty ?? '') === d
                      ? 'bg-surface font-semibold text-fg shadow-sm'
                      : 'text-muted'
                  }`}
                >
                  {d ? t(DIFFICULTY_LABEL[d]) : t('problems.all')}
                </button>
              ))}
            </div>
            <select
              aria-label={t('problems.topic')}
              value={filters.tags ?? ''}
              onChange={(e) => setFilter('tags', e.target.value || undefined)}
              className="h-11 rounded-full border border-line bg-surface-2 px-3 text-sm"
            >
              <option value="">{t('problems.allTags')}</option>
              {tags.data?.tags.map((tag) => (
                <option key={tag.slug} value={tag.slug}>
                  {tag.name} ({tag.count})
                </option>
              ))}
            </select>
            {me.data ? (
              <select
                aria-label={t('problems.status')}
                value={filters.status ?? ''}
                onChange={(e) => setFilter('status', e.target.value || undefined)}
                className="h-11 rounded-full border border-line bg-surface-2 px-3 text-sm"
              >
                <option value="">{t('problems.statusAll')}</option>
                <option value="solved">{t('problems.statusSolved')}</option>
                <option value="attempted">{t('problems.statusAttempted')}</option>
                <option value="unsolved">{t('problems.statusUnsolved')}</option>
              </select>
            ) : null}
          </div>

          {list.isError && problems.length === 0 ? (
            <EmptyState
              title={isOffline(list.error) ? t('problems.offline') : errorMessage(list.error, t)}
              action={
                <Button variant="secondary" onClick={() => void list.refetch()}>
                  {t('problems.retry')}
                </Button>
              }
            />
          ) : list.isSuccess && problems.length === 0 ? (
            <EmptyState
              title={t('problems.empty')}
              action={
                Object.values(filters).some(Boolean) ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearch('');
                      setParams(new URLSearchParams(), { replace: true });
                    }}
                  >
                    {t('problems.clearFilters')}
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul
              className="divide-y divide-line rounded-2xl border border-line bg-surface"
              data-testid="problem-list"
            >
              {problems.map((p) => (
                <li key={p.slug}>
                  <Link
                    to={`/problems/${p.slug}`}
                    className="flex min-h-16 items-center gap-3 px-4 py-2"
                    data-testid="problem-row"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.title}</span>
                      <span className="block truncate text-xs text-muted">
                        <span className={DIFFICULTY_CLASS[p.difficulty]}>
                          {t(DIFFICULTY_LABEL[p.difficulty])}
                        </span>
                        {p.tags.length ? ` · ${p.tags.join(', ')}` : ''}
                      </span>
                    </span>
                    {p.status ? (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                          p.status === 'solved' ? 'bg-surface-2 text-ok' : 'bg-surface-2 text-muted'
                        }`}
                      >
                        {p.status === 'solved'
                          ? `✓ ${t('problems.statusSolved')}`
                          : t('problems.statusAttempted')}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {list.hasNextPage ? (
            <Button
              variant="secondary"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {t('problems.loadMore')}
            </Button>
          ) : null}
        </div>
      </main>
    </>
  );
}
