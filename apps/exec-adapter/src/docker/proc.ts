import { spawn } from 'node:child_process';

const TAIL_BYTES = 4096;

export interface ProcResult {
  code: number | null;
  stdout: string;
  stderr: string;
  /** Total bytes the process wrote (also counted after the kill threshold). */
  bytes: number;
  overflow: boolean;
  timedOut: boolean;
  aborted: boolean;
}

/**
 * Runs a command, feeding `stdin`, collecting output up to `captureBytes`, and calling `kill`
 * (which stops the container, not just the docker CLI) when the output passes `killBytes`,
 * the deadline passes, or `signal` aborts.
 */
export function runProc(
  cmd: string,
  args: string[],
  opts: {
    stdin?: string;
    captureBytes: number;
    killBytes: number;
    timeoutMs: number;
    kill: () => void;
    signal?: AbortSignal | undefined;
  },
): Promise<ProcResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    // Each stream has its own budget, so a flood on stdout never hides stderr.
    const chunks = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
    const captured = { stdout: 0, stderr: 0 };
    // The last bytes of stderr are always kept: the sandbox's status line is written there last.
    let stderrTail = Buffer.alloc(0);
    let bytes = 0;
    let overflow = false;
    let timedOut = false;
    let aborted = false;
    let killed = false;
    const stop = () => {
      if (killed) return;
      killed = true;
      opts.kill();
    };

    const collect = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      bytes += chunk.length;
      if (captured[stream] < opts.captureBytes) {
        const take = chunk.subarray(0, opts.captureBytes - captured[stream]);
        chunks[stream].push(take);
        captured[stream] += take.length;
      }
      if (stream === 'stderr') {
        const joined = Buffer.concat([stderrTail, chunk]);
        stderrTail = joined.subarray(Math.max(0, joined.length - TAIL_BYTES));
      }
      if (bytes > opts.killBytes && !overflow) {
        overflow = true;
        stop();
      }
    };
    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));

    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, opts.timeoutMs);
    const onAbort = () => {
      aborted = true;
      stop();
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      const head = Buffer.concat(chunks.stderr);
      // Stderr longer than the budget: keep its head, then its tail (which ends with the status line).
      const stderr =
        captured.stderr >= opts.captureBytes && !head.subarray(-TAIL_BYTES).equals(stderrTail)
          ? `${head.toString('utf8')}\n…\n${stderrTail.toString('utf8')}`
          : head.toString('utf8');
      resolve({
        code,
        stdout: Buffer.concat(chunks.stdout).toString('utf8'),
        stderr,
        bytes,
        overflow,
        timedOut,
        aborted,
      });
    });

    // A program that never reads stdin closes the pipe early; that is not an error.
    child.stdin.on('error', () => {});
    child.stdin.end(opts.stdin ?? '');
  });
}

/** Fire-and-forget `docker kill` (the container is --rm, so it is removed too). */
export function dockerKill(name: string): void {
  const p = spawn('docker', ['kill', name], { stdio: 'ignore' });
  p.on('error', () => {});
}
