import { create } from 'zustand';
import type { RunResult } from '../features/console/mockRun';
import type { SaveStatus } from '../features/editor/autosave';

export type ConsoleTab = 'input' | 'output' | 'errors';
export const CONSOLE_SNAP_POINTS = [0.4, 0.9] as const;

export type RunState =
  { status: 'idle' } | { status: 'running' } | { status: 'done'; result: RunResult };

/** UI/session state only (Blueprint §13). File content lives in CodeMirror and Dexie. */
interface UiState {
  saveStatus: SaveStatus | 'too_large';
  consoleOpen: boolean;
  consoleSnap: number | string | null;
  consoleTab: ConsoleTab;
  stdin: string;
  run: RunState;
  setSaveStatus: (s: UiState['saveStatus']) => void;
  setConsoleOpen: (open: boolean) => void;
  setConsoleSnap: (snap: number | string | null) => void;
  setConsoleTab: (tab: ConsoleTab) => void;
  setStdin: (stdin: string) => void;
  setRun: (run: RunState) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  saveStatus: 'idle',
  consoleOpen: false,
  consoleSnap: CONSOLE_SNAP_POINTS[0],
  consoleTab: 'output',
  stdin: '',
  run: { status: 'idle' },
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  setConsoleOpen: (consoleOpen) => set({ consoleOpen }),
  setConsoleSnap: (consoleSnap) => set({ consoleSnap }),
  setConsoleTab: (consoleTab) => set({ consoleTab }),
  setStdin: (stdin) => set({ stdin }),
  setRun: (run) => set({ run }),
}));
