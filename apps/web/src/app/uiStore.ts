import { create } from 'zustand';
import type { Run } from '@pocketcode/shared/api';
import type { SaveStatus } from '../features/editor/autosave';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

export type ConsoleTab = 'input' | 'output' | 'errors';
export const CONSOLE_SNAP_POINTS = [0.4, 0.9] as const;

/** What the console shows for a finished run (a server run, or a local refusal). */
export type RunDisplay = Pick<
  Run,
  | 'outcome'
  | 'stdout'
  | 'stderr'
  | 'compileOutput'
  | 'exitCode'
  | 'timeMs'
  | 'memoryKb'
  | 'truncated'
>;

/**
 * Which run the console follows. The run's status itself is server state and lives in the
 * TanStack Query cache under its id (Blueprint §13); only the id is UI state.
 */
export type RunState =
  | { status: 'idle' }
  | { status: 'starting' }
  | { status: 'remote'; id: string; fileName: string }
  | { status: 'local'; result: RunDisplay; fileName: string };

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  durationMs: number;
}

let toastId = 0;

/** UI/session state only (Blueprint §13). Content lives in CodeMirror and Dexie; routes in the URL. */
interface UiState {
  saveStatus: SaveStatus | 'too_large';
  /** Blueprint §14 status indicator; 'off' when signed out. */
  syncStatus: SyncStatus;
  consoleOpen: boolean;
  consoleSnap: number | string | null;
  consoleTab: ConsoleTab;
  stdin: string;
  run: RunState;
  filesDrawerOpen: boolean;
  treePaneOpen: boolean;
  toasts: Toast[];
  setSaveStatus: (s: UiState['saveStatus']) => void;
  setSyncStatus: (s: SyncStatus) => void;
  setConsoleOpen: (open: boolean) => void;
  setConsoleSnap: (snap: number | string | null) => void;
  setConsoleTab: (tab: ConsoleTab) => void;
  setStdin: (stdin: string) => void;
  setRun: (run: RunState) => void;
  setFilesDrawerOpen: (open: boolean) => void;
  setTreePaneOpen: (open: boolean) => void;
  toast: (t: Omit<Toast, 'id' | 'durationMs'> & { durationMs?: number }) => number;
  dismissToast: (id: number) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  saveStatus: 'idle',
  syncStatus: 'off',
  consoleOpen: false,
  consoleSnap: CONSOLE_SNAP_POINTS[0],
  consoleTab: 'output',
  stdin: '',
  run: { status: 'idle' },
  filesDrawerOpen: false,
  treePaneOpen: true,
  toasts: [],
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  setSyncStatus: (syncStatus) => set({ syncStatus }),
  setConsoleOpen: (consoleOpen) => set({ consoleOpen }),
  setConsoleSnap: (consoleSnap) => set({ consoleSnap }),
  setConsoleTab: (consoleTab) => set({ consoleTab }),
  setStdin: (stdin) => set({ stdin }),
  setRun: (run) => set({ run }),
  setFilesDrawerOpen: (filesDrawerOpen) => set({ filesDrawerOpen }),
  setTreePaneOpen: (treePaneOpen) => set({ treePaneOpen }),
  toast: (t) => {
    const id = ++toastId;
    // One snackbar at a time: a new one replaces the old (its undo window has effectively passed).
    set({ toasts: [{ durationMs: 5000, ...t, id }] });
    return id;
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
