/**
 * The shell's handle on sync. The engine and its controller load on first use, so the shell bundle
 * only carries these few lines (Blueprint §2 budget).
 */
import type * as ControllerModule from '../data/sync/controller';

type Controller = typeof ControllerModule;

let loading: Promise<Controller> | null = null;
const load = () => (loading ??= import('../data/sync/controller'));

export const syncControl = {
  start: () => load().then((c) => c.start()),
  stop: () => load().then((c) => c.stop()),
  forgetAccount: () => load().then((c) => c.forgetAccount()),
  now: () => load().then((c) => c.syncNow()),
  uploadLocal: () => load().then((c) => c.uploadLocal()),
  localOnlyCount: () => load().then((c) => c.localOnlyCount()),
  resolve: (fileId: string, how: 'keepMine' | 'keepTheirs' | 'keepBoth') =>
    load().then((c) => c.resolveConflict(fileId, how)),
};
