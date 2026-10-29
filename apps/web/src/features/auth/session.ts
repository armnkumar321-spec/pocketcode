import { useQuery } from '@tanstack/react-query';
import { ApiError, api, type Me } from '../../data/api';
import { queryClient, queryKeys } from '../../data/queryClient';
import { syncControl } from '../../lib/syncControl';

/** The signed-in user, or null for anonymous use (still fully supported, Blueprint §15). */
export function useMe() {
  return useQuery<Me | null>({
    queryKey: queryKeys.me,
    queryFn: () =>
      api.me().catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }),
    staleTime: 5 * 60_000,
  });
}

/** Signing in starts sync for that account; signing out stops it (local data stays). */
export const setMe = (me: Me | null) => {
  queryClient.setQueryData(queryKeys.me, me);
  void (me ? syncControl.start() : syncControl.stop());
};

/** Only same-app paths are followed after sign-in (no open redirects). */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : '/';
}
