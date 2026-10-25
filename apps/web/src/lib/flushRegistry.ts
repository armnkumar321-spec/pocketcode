/**
 * Lets shell code (update prompt) flush unsaved editor text without importing the editor chunk.
 * The editor registers its flush while mounted.
 */
const flushers = new Set<() => Promise<void>>();

export function registerFlush(fn: () => Promise<void>): () => void {
  flushers.add(fn);
  return () => flushers.delete(fn);
}

export async function flushAll(): Promise<void> {
  await Promise.all([...flushers].map((fn) => fn().catch(() => {})));
}
