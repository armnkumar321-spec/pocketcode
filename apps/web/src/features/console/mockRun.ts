import { getLanguage, type LanguageId } from '@pocketcode/shared';

/** Shape mirrors the Blueprint §9 run result so Stage 3 can swap in the real API. */
export interface RunResult {
  outcome: 'ok' | 'compile_error' | 'runtime_error';
  stdout: string;
  stderr: string;
  compileOutput: string;
  exitCode: number;
  timeMs: number;
  mock: true;
}

export interface RunInput {
  languageId: LanguageId;
  fileName: string;
  source: string;
  stdin: string;
}

/** Marker that makes the mock produce a compile error on that line (to exercise the Errors tab). */
export const MOCK_COMPILE_ERROR_MARKER = 'MOCK_COMPILE_ERROR';

/** Stage 1 stand-in for POST /runs. Nothing is executed. */
export async function mockRun(input: RunInput, delayMs = 600): Promise<RunResult> {
  const started = performance.now();
  await new Promise((r) => setTimeout(r, delayMs));
  const lang = getLanguage(input.languageId);
  const lines = input.source.split('\n');
  const errorLine = lines.findIndex((l) => l.includes(MOCK_COMPILE_ERROR_MARKER));
  const timeMs = Math.round(performance.now() - started);

  if (errorLine >= 0) {
    return {
      outcome: 'compile_error',
      stdout: '',
      stderr: '',
      compileOutput: `${input.fileName}:${errorLine + 1}:1: error: mock compile error (${MOCK_COMPILE_ERROR_MARKER} found)`,
      exitCode: 1,
      timeMs,
      mock: true,
    };
  }

  const stdinNote = input.stdin
    ? `stdin (${input.stdin.length} chars):\n${input.stdin}`
    : 'stdin: (empty)';
  return {
    outcome: 'ok',
    stdout: `[mock run: no code was executed]\n${lang.displayName}, ${lines.length} lines received.\n${stdinNote}`,
    stderr: '',
    compileOutput: '',
    exitCode: 0,
    timeMs,
    mock: true,
  };
}
