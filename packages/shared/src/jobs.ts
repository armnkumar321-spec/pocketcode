import type { CheckerKind } from './checkers';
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
  /** API → exec-adapter: a submission judged against every test of a problem. */
  submissions: 'submissions',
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

/** Verdicts (Blueprint §8). CE/IE apply to the whole submission. */
export type Verdict = 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'CE' | 'IE';

/**
 * A submission to judge. Hidden test data reaches the execution tier only (never a client);
 * the checker runs in the worker's own code, not in the sandbox (Blueprint §10).
 */
export interface SubmitJob {
  submissionId: string;
  languageId: LanguageId;
  fileName: string;
  source: string;
  limits: RunLimits;
  checker: CheckerKind;
  floatEpsilon: number;
  tests: { ordinal: number; isSample: boolean; input: string; expectedOutput: string }[];
}

export interface TestVerdict {
  ordinal: number;
  verdict: Verdict;
  timeMs: number | null;
  memoryKb: number | null;
  /** Samples only: a short stdout excerpt and the checker's message. */
  stdoutExcerpt?: string;
  message?: string;
}

export interface SubmitOutcome {
  verdict: Verdict;
  compileOutput: string;
  /** Tests that ran, in order; judging stops at the first non-AC. */
  results: TestVerdict[];
}

export type RunResultJob =
  | { type: 'started'; executionId: string; provider: string; at: string }
  | {
      type: 'completed';
      executionId: string;
      provider: string;
      at: string;
      result: ProviderResult;
    }
  | { type: 'submission-started'; submissionId: string; provider: string; at: string }
  | {
      type: 'submission-completed';
      submissionId: string;
      provider: string;
      at: string;
      outcome: SubmitOutcome;
    };

/** BullMQ connection options from a redis:// or rediss:// URL (shared by API and exec-adapter). */
export function redisConnectionOptions(url: string) {
  // No `URL` global here: this package is shared by browser and Node code without either's types.
  const m = /^(rediss?):\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^:/?#]+)(?::(\d+))?/.exec(url);
  if (!m) throw new Error(`Invalid Redis URL: ${url}`);
  const [, scheme, username, password, host, port] = m;
  return {
    host: host!,
    port: Number(port ?? 6379),
    ...(username ? { username: decodeURIComponent(username) } : {}),
    ...(password ? { password: decodeURIComponent(password) } : {}),
    ...(scheme === 'rediss' ? { tls: {} } : {}),
    // Required by BullMQ for connections that run blocking commands.
    maxRetriesPerRequest: null,
  };
}
