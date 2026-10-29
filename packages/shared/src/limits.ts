/** Blueprint §14: editable files are capped at 256 KB in MVP. */
export const MAX_EDITABLE_FILE_BYTES = 256 * 1024;

/** Blueprint §10: source size limit for runs and submissions. */
export const MAX_SOURCE_BYTES = 64 * 1024;

/** Blueprint §10: stdin limit for ad-hoc runs. */
export const MAX_STDIN_BYTES = 1024 * 1024;

/** Working rule 2: autosave debounce. */
export const AUTOSAVE_DEBOUNCE_MS = 500;

/** Blueprint §10 execution limits (defaults; per-language multipliers apply to CPU time). */
export const RUN_LIMITS = {
  compileMs: 10_000,
  cpuMs: 2_000,
  wallMs: 5_000,
  memoryKb: 256 * 1024,
  processes: 64,
  /** Bytes of stdout/stderr returned to the client. */
  outputReturnBytes: 64 * 1024,
  /** The run is killed once it writes this much. */
  outputKillBytes: 1024 * 1024,
} as const;

/** Blueprint §10 quotas. */
export const SUBMIT_QUOTAS = { userPerDay: 100, concurrentPerUser: 1 } as const;

export const RUN_QUOTAS = {
  userPerDay: 300,
  guestPerDay: 50,
  guestPerHour: 10,
  concurrentPerUser: 1,
} as const;

/** Polling with backoff (Blueprint §9): 500 ms → 1 s → 2 s. */
export const RUN_POLL_MS = [500, 1000, 2000] as const;

/** Sync (Blueprint §14): batch sizes, triggers and backoff. */
export const SYNC = {
  pullPageSize: 200,
  pushMaxItems: 100,
  /** Client-side batch budget; the server accepts bodies up to `pushBodyLimitBytes`. */
  pushMaxBytes: 2 * 1024 * 1024,
  pushBodyLimitBytes: 4 * 1024 * 1024,
  intervalMs: 60_000,
  settleMs: 5_000,
  backoffMaxMs: 5 * 60_000,
  tombstoneTtlMs: 30 * 24 * 60 * 60 * 1000,
} as const;
