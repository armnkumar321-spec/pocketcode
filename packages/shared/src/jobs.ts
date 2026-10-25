import type { LanguageId } from './languages';
import type { RUN_LIMITS } from './limits';

/**
 * Queue contract between the API and the exec-adapter (Blueprint §5): user code crosses a queue
 * to the isolated execution tier, which has queue credentials only, never database access.
 */
export const QUEUES = {
  /** API → exec-adapter: code to run. */
  runs: 'runs',
  /** exec-adapter → API's results worker: status updates and results. */
  runResults: 'run-results',
} as const;

export type RunLimits = { -readonly [K in keyof typeof RUN_LIMITS]: number };

export interface RunJob {
  executionId: string;
  languageId: LanguageId;
  fileName: string;
  source: string;
  stdin: string;
  limits: RunLimits;
}

export type ProviderOutcome =
  | 'ok'
  | 'compile_error'
  | 'runtime_error'
  | 'time_limit'
  | 'memory_limit'
  | 'output_limit'
  | 'internal_error';

export interface ProviderResult {
  outcome: ProviderOutcome;
  stdout: string;
  stderr: string;
  compileOutput: string;
  exitCode: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  truncated: boolean;
}

export type RunResultJob =
  | { type: 'started'; executionId: string; provider: string; at: string }
  | {
      type: 'completed';
      executionId: string;
      provider: string;
      at: string;
      result: ProviderResult;
    };
