import { getLanguage, type ProviderOutcome, type ProviderResult } from '@pocketcode/shared';
import { capText } from '../output';
import { ProviderError, type ExecutionProvider, type RunRequest } from '../provider';

/** Judge0 CE status ids (https://ce.judge0.com/statuses). */
const STATUS = {
  inQueue: 1,
  processing: 2,
  accepted: 3,
  wrongAnswer: 4,
  timeLimit: 5,
  compileError: 6,
  sigsegv: 7,
  sigxfsz: 8,
  sigfpe: 9,
  sigabrt: 10,
  nzec: 11,
  runtimeOther: 12,
  internalError: 13,
  execFormatError: 14,
} as const;

interface Judge0Submission {
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  message: string | null;
  exit_code: number | null;
  time: string | null;
  memory: number | null;
  status: { id: number; description: string };
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const unb64 = (s: string | null) => (s ? Buffer.from(s, 'base64').toString('utf8') : '');

const POLL_MS = [250, 250, 500, 500, 1000] as const;

/** Maps a finished Judge0 submission onto our outcome vocabulary. */
export function mapJudge0Status(
  sub: Pick<Judge0Submission, 'status' | 'memory'>,
  memoryLimitKb: number,
): ProviderOutcome {
  switch (sub.status.id) {
    case STATUS.accepted:
    case STATUS.wrongAnswer: // no expected_output is sent for ad-hoc runs, so this is just "ran"
      return 'ok';
    case STATUS.timeLimit:
      return 'time_limit';
    case STATUS.compileError:
      return 'compile_error';
    case STATUS.sigxfsz:
      return 'output_limit';
    case STATUS.sigsegv:
    case STATUS.sigfpe:
    case STATUS.sigabrt:
    case STATUS.nzec:
    case STATUS.runtimeOther:
      // isolate reports a memory kill as a runtime error; the peak tells them apart.
      return sub.memory !== null && sub.memory >= memoryLimitKb * 0.95
        ? 'memory_limit'
        : 'runtime_error';
    default:
      return 'internal_error';
  }
}

/**
 * Self-hosted Judge0 CE on the isolated execution VM (Blueprint §10). Never called from the
 * browser; URL and token live only in the execution tier. Network stays disabled per submission
 * and in judge0.conf.
 */
export class Judge0Provider implements ExecutionProvider {
  readonly name = 'judge0';

  constructor(
    private readonly baseUrl: string,
    private readonly authToken: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private headers(): Record<string, string> {
    return {
      'content-type': 'application/json',
      ...(this.authToken ? { 'x-auth-token': this.authToken } : {}),
    };
  }

  async health(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/about`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(3000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async run(req: RunRequest, signal?: AbortSignal): Promise<ProviderResult> {
    const { limits } = req;
    const lang = getLanguage(req.languageId);
    const create = await this.call('/submissions?base64_encoded=true&wait=false', {
      method: 'POST',
      body: JSON.stringify({
        language_id: lang.judge0Id,
        source_code: b64(req.source),
        stdin: b64(req.stdin),
        cpu_time_limit: limits.cpuMs / 1000,
        wall_time_limit: limits.wallMs / 1000,
        memory_limit: limits.memoryKb,
        max_processes_and_or_threads: limits.processes,
        max_file_size: Math.floor(limits.outputKillBytes / 1024),
        enable_network: false,
        redirect_stderr_to_stdout: false,
      }),
      signal,
    });
    const { token } = (await create.json()) as { token?: string };
    if (!token) throw new ProviderError('Judge0 returned no token');

    const deadline = Date.now() + limits.compileMs + limits.wallMs + 15_000;
    for (let i = 0; ; i++) {
      if (signal?.aborted) throw new ProviderError('aborted');
      if (Date.now() > deadline) throw new ProviderError('Judge0 did not finish in time');
      await new Promise((r) => setTimeout(r, POLL_MS[Math.min(i, POLL_MS.length - 1)]));
      const res = await this.call(
        `/submissions/${encodeURIComponent(token)}?base64_encoded=true&fields=stdout,stderr,compile_output,message,exit_code,time,memory,status`,
        { method: 'GET', signal },
      );
      const sub = (await res.json()) as Judge0Submission;
      if (sub.status.id === STATUS.inQueue || sub.status.id === STATUS.processing) continue;
      if (sub.status.id === STATUS.internalError || sub.status.id === STATUS.execFormatError) {
        throw new ProviderError(`Judge0 ${sub.status.description}`);
      }
      const stdout = capText(unb64(sub.stdout), limits.outputReturnBytes);
      const stderr = capText(unb64(sub.stderr), limits.outputReturnBytes);
      const compile = capText(unb64(sub.compile_output), limits.outputReturnBytes);
      return {
        outcome: mapJudge0Status(sub, limits.memoryKb),
        stdout: stdout.text,
        stderr: stderr.text,
        compileOutput: compile.text,
        exitCode: sub.exit_code,
        timeMs: sub.time === null ? null : Math.round(Number(sub.time) * 1000),
        memoryKb: sub.memory,
        truncated: stdout.truncated || stderr.truncated || compile.truncated,
      };
    }
  }

  private async call(
    path: string,
    init: { method: string; body?: string; signal?: AbortSignal | undefined },
  ) {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: init.method,
        headers: this.headers(),
        ...(init.body ? { body: init.body } : {}),
        ...(init.signal ? { signal: init.signal } : {}),
      });
    } catch (err) {
      throw new ProviderError(`Judge0 unreachable: ${(err as Error).message}`);
    }
    if (!res.ok)
      throw new ProviderError(`Judge0 ${init.method} ${path.split('?')[0]} → ${res.status}`);
    return res;
  }
}
