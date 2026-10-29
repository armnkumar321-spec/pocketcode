/**
 * How the sync engine tells the editor that stored files changed under it (a pull or a resolved
 * conflict), without importing the editor (CodeMirror stays out of the shell, like flushRegistry).
 */
type RemoteChangeListener = (fileIds: string[]) => void | Promise<void>;

let listener: RemoteChangeListener | null = null;

export function onRemoteChange(fn: RemoteChangeListener): void {
  listener = fn;
}

export async function notifyRemoteChange(fileIds: string[]): Promise<void> {
  if (fileIds.length > 0) await listener?.(fileIds);
}
