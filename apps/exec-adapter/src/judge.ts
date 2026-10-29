import {
  check,
  type ProviderResult,
  type SubmitJob,
  type SubmitOutcome,
  type TestVerdict,
  type Verdict,
} from '@pocketcode/shared';
import type { ExecutionProvider } from './provider';

/** Sample excerpts shown to the user are short; hidden tests never carry output back. */
const SAMPLE_EXCERPT_CHARS = 2000;

const RESOURCE_VERDICT: Record<ProviderResult['outcome'], Verdict | null> = {
  ok: null, // decided by the checker
  compile_error: 'CE',
  runtime_error: 'RE',
  time_limit: 'TLE',
  memory_limit: 'MLE',
  output_limit: 'RE',
  internal_error: 'IE',
};

/**
 * Judges a submission (Blueprint §10): compile once, run tests in order, compare each output
 * with the problem's checker in *our* code, and stop at the first test that is not accepted.
 */
export async function judge(
  provider: ExecutionProvider,
  job: SubmitJob,
  signal?: AbortSignal,
): Promise<SubmitOutcome> {
  const results: TestVerdict[] = [];
  let verdict: Verdict = 'AC';
  let compileOutput = '';

  await provider.runBatch(
    { languageId: job.languageId, fileName: job.fileName, source: job.source, limits: job.limits },
    job.tests.map((t) => t.input),
    (i, r) => {
      compileOutput = r.compileOutput;
      if (r.outcome === 'compile_error') {
        verdict = 'CE';
        return 'stop';
      }
      const test = job.tests[i]!;
      let v = RESOURCE_VERDICT[r.outcome];
      let message: string | undefined;
      if (v === null) {
        const c = check(job.checker, test.expectedOutput, r.stdout, job.floatEpsilon);
        v = c.ok ? 'AC' : 'WA';
        message = c.message;
      }
      results.push({
        ordinal: test.ordinal,
        verdict: v,
        timeMs: r.timeMs,
        memoryKb: r.memoryKb,
        ...(test.isSample
          ? {
              stdoutExcerpt: r.stdout.slice(0, SAMPLE_EXCERPT_CHARS),
              ...(message ? { message } : {}),
            }
          : {}),
      });
      if (v !== 'AC') {
        verdict = v;
        return 'stop';
      }
      return 'continue';
    },
    signal,
  );
  return { verdict, compileOutput, results };
}
