import type { ProviderResult, RunJob } from '@pocketcode/shared';

export type RunRequest = Pick<RunJob, 'languageId' | 'fileName' | 'source' | 'stdin' | 'limits'>;
export type BatchRequest = Omit<RunRequest, 'stdin'>;

/**
 * The seam between our job model and whatever sandbox runs code (Blueprint §23). Judge0 is the
 * MVP provider; a custom runner can replace it language by language through config.
 *
 * `run` resolves with a result for anything the user's code did (including compile errors,
 * crashes and limits). It rejects only on infrastructure failure, which the worker may retry.
 */
export interface ExecutionProvider {
  readonly name: string;
  run(request: RunRequest, signal?: AbortSignal): Promise<ProviderResult>;
  /**
   * Compiles once and runs every input (a submission). `onEach` may return 'stop' to end early;
   * providers that batch remotely (Judge0) run everything but still stop reporting at that point.
   * A compile error yields a single compile_error result.
   */
  runBatch(
    request: BatchRequest,
    inputs: string[],
    onEach: (index: number, result: ProviderResult) => 'continue' | 'stop',
    signal?: AbortSignal,
  ): Promise<ProviderResult[]>;
  health(): Promise<boolean>;
}

/** An infrastructure failure: safe to retry, never the user's fault. */
export class ProviderError extends Error {}
