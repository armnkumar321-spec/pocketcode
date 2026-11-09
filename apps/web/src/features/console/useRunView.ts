import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RUN_POLL_MS } from '@pocketcode/shared';
import { useT } from '../../app/prefs';
import { useUiStore, type RunDisplay } from '../../app/uiStore';
import { api } from '../../data/api';
import { queryKeys } from '../../data/queryClient';
import { errorMessage } from '../../lib/errorMessage';

export interface RunView {
  phase: 'idle' | 'running' | 'done';
  result: RunDisplay | null;
  fileName: string | null;
}

/**
 * The run the console follows. Remote runs are polled through TanStack Query with the server's
 * own backoff hint (`pollAfterMs`: 500 ms → 1 s → 2 s) until they complete.
 */
export function useRunView(): RunView {
  const t = useT();
  const run = useUiStore((s) => s.run);
  const remoteId = run.status === 'remote' ? run.id : null;
  const query = useQuery({
    queryKey: queryKeys.run(remoteId ?? ''),
    queryFn: () => api.getRun(remoteId!),
    enabled: remoteId !== null,
    staleTime: Infinity,
    refetchInterval: (q) => {
      const data = q.state.data;
      if (data?.status === 'completed') return false;
      return data?.pollAfterMs ?? RUN_POLL_MS[0];
    },
  });

  // When a run ends in an error, show the Errors tab once (not again on every re-render).
  const switchedFor = useRef<string | null>(null);
  const data = query.data;
  useEffect(() => {
    if (!remoteId || data?.status !== 'completed' || switchedFor.current === remoteId) return;
    switchedFor.current = remoteId;
    if (data.outcome === 'compile_error' || data.outcome === 'runtime_error') {
      useUiStore.getState().setConsoleTab('errors');
    }
  }, [remoteId, data]);

  if (run.status === 'idle') return { phase: 'idle', result: null, fileName: null };
  if (run.status === 'local') return { phase: 'done', result: run.result, fileName: run.fileName };
  if (run.status === 'starting') return { phase: 'running', result: null, fileName: null };
  if (query.isError) {
    return {
      phase: 'done',
      fileName: run.fileName,
      result: {
        outcome: 'internal_error',
        stdout: '',
        stderr: errorMessage(query.error, t, 'run'),
        compileOutput: '',
        exitCode: null,
        timeMs: null,
        memoryKb: null,
        truncated: false,
      },
    };
  }
  if (data?.status === 'completed') return { phase: 'done', result: data, fileName: run.fileName };
  return { phase: 'running', result: null, fileName: run.fileName };
}
