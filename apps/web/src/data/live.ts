import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';

/**
 * Subscribes a component to a Dexie query; re-runs when any table it read changes.
 * Returns `undefined` until the first result arrives.
 */
export function useLiveQuery<T>(query: () => Promise<T>, deps: readonly unknown[]): T | undefined {
  const [value, setValue] = useState<{ deps: readonly unknown[]; value: T } | undefined>(undefined);

  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue({ deps, value: v }),
      error: (err: unknown) => console.error('liveQuery failed', err),
    });
    return () => sub.unsubscribe();
    // The caller's deps decide when to resubscribe; `query` is a fresh closure every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Drop a result computed for older deps (e.g. the previous project) instead of showing it.
  return value && sameDeps(value.deps, deps) ? value.value : undefined;
}

function sameDeps(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}
