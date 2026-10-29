import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

/**
 * Server state lives here, and only here (Blueprint §13): session, run status, later problems.
 * Imported only by lazy routes, so TanStack Query stays out of the shell bundle.
 * File content is never cached here (IndexedDB is its home).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) =>
        !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
    mutations: { retry: false },
  },
});

export const queryKeys = {
  me: ['me'] as const,
  run: (id: string) => ['run', id] as const,
  problems: (params: Record<string, string | undefined>) => ['problems', params] as const,
  problem: (slug: string) => ['problem', slug] as const,
  tags: ['tags'] as const,
  submission: (id: string) => ['submission', id] as const,
  submissions: (slug: string) => ['submissions', slug] as const,
  progress: ['progress'] as const,
};
