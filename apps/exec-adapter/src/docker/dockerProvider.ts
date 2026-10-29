import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import type { ProviderResult, RunLimits } from '@pocketcode/shared';
import { capText } from '../output';
import {
  ProviderError,
  type BatchRequest,
  type ExecutionProvider,
  type RunRequest,
} from '../provider';
import { DOCKER_IMAGES, DOCKER_LANGUAGES, type DockerLanguageSpec } from './languages';
import { dockerKill, runProc } from './proc';

/** Extra time the host allows beyond the in-container limits before it kills the container. */
const HOST_GRACE_MS = 3_000;
const COMPILE_MEMORY = '512m';
const MARKER = '__PC_EXIT__';
/** Node heap exhaustion, Java OutOfMemoryError, Python MemoryError. */
const RUNTIME_OOM = /JavaScript heap out of memory|java\.lang\.OutOfMemoryError|^MemoryError\b/m;
/** "nobody": the sandbox never runs as root. */
const SANDBOX_USER = '65534:65534';

/**
 * Hardening shared by compile and run containers (ADR 0002): no network, read-only root, no
 * capabilities, no privilege escalation, non-root, bounded processes and CPU.
 */
function baseArgs(name: string, processes: number): string[] {
  return [
    'run',
    '--rm',
    '-i',
    '--name',
    name,
    '--network',
    'none',
    '--read-only',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--user',
    SANDBOX_USER,
    '--pids-limit',
    String(processes),
    '--cpus',
    '1',
    '--ulimit',
    'fsize=1048576:1048576',
    '--ulimit',
    'core=0:0',
    '-e',
    'HOME=/tmp',
    '-w',
    '/box',
  ];
}

export interface ParsedRun {
  exitCode: number | null;
  peakBytes: number | null;
  oomKills: number;
  elapsedNs: bigint | null;
  stderr: string;
}

/** Splits our trailing status line off the program's stderr. The last marker wins. */
export function parseRunStderr(stderr: string): ParsedRun {
  const idx = stderr.lastIndexOf(MARKER);
  if (idx < 0) return { exitCode: null, peakBytes: null, oomKills: 0, elapsedNs: null, stderr };
  const [code, peak, oom, elapsed] = stderr
    .slice(idx + MARKER.length)
    .trim()
    .split(/\s+/);
  const before = stderr.slice(0, idx);
  return {
    exitCode: code && /^\d+$/.test(code) ? Number(code) : null,
    peakBytes: peak && /^\d+$/.test(peak) ? Number(peak) : null,
    oomKills: oom && /^\d+$/.test(oom) ? Number(oom) : 0,
    elapsedNs: elapsed && /^\d+$/.test(elapsed) ? BigInt(elapsed) : null,
    stderr: before.endsWith('\n') ? before.slice(0, -1) : before,
  };
}

export class DockerSandboxProvider implements ExecutionProvider {
  readonly name = 'docker-sandbox';

  constructor(env: string = process.env.NODE_ENV ?? 'development') {
    // ADR 0002: containers are not an isolation boundary we trust with the public internet.
    if (env === 'production')
      throw new Error('DockerSandboxProvider is for local development only');
  }

  async health(): Promise<boolean> {
    const res = spawnSync('docker', ['image', 'inspect', ...DOCKER_IMAGES], { stdio: 'ignore' });
    return res.status === 0;
  }

  async run(req: RunRequest, signal?: AbortSignal): Promise<ProviderResult> {
    const [result] = await this.runBatch(req, [req.stdin], () => 'stop', signal);
    return result!;
  }

  /**
   * Compiles once, then runs each input in a fresh container. `onEach` sees every result as it
   * lands and may stop early (judging stops at the first non-AC, Blueprint §10).
   */
  async runBatch(
    req: BatchRequest,
    inputs: string[],
    onEach: (index: number, result: ProviderResult) => 'continue' | 'stop',
    signal?: AbortSignal,
  ): Promise<ProviderResult[]> {
    const spec = DOCKER_LANGUAGES[req.languageId];
    const dir = await mkdtemp(join(tmpdir(), 'pc-run-'));
    try {
      await chmod(dir, 0o777);
      await writeFile(join(dir, spec.file), req.source, { mode: 0o644 });
      const compiled = await this.compile(dir, spec, req.limits, signal);
      if (compiled.error) {
        onEach(0, compiled.error);
        return [compiled.error];
      }
      const results: ProviderResult[] = [];
      for (let i = 0; i < inputs.length; i++) {
        const result = await this.runOne(
          dir,
          spec,
          req.limits,
          inputs[i]!,
          compiled.output,
          signal,
        );
        results.push(result);
        if (onEach(i, result) === 'stop') break;
      }
      return results;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Compiles in its own container (more memory, rw /box). Returns output, or a compile_error result. */
  private async compile(
    dir: string,
    spec: DockerLanguageSpec,
    limits: RunLimits,
    signal: AbortSignal | undefined,
  ): Promise<{ output: string; error: ProviderResult | null }> {
    let compileOutput = '';
    if (spec.compile) {
      const name = `pc-compile-${randomUUID()}`;
      const compile = await runProc(
        'docker',
        [
          ...baseArgs(name, limits.processes * 2),
          '--memory',
          COMPILE_MEMORY,
          '--memory-swap',
          COMPILE_MEMORY,
          '--tmpfs',
          '/tmp:rw,exec,size=128m',
          '-v',
          `${dir}:/box`,
          spec.image,
          'timeout',
          '-s',
          'KILL',
          String(Math.ceil(limits.compileMs / 1000)),
          'sh',
          '-c',
          `${spec.compile} 2>&1`,
        ],
        {
          captureBytes: limits.outputReturnBytes,
          killBytes: limits.outputKillBytes,
          timeoutMs: limits.compileMs + HOST_GRACE_MS + 5_000,
          kill: () => dockerKill(name),
          signal,
        },
      );
      if (compile.aborted) throw new ProviderError('aborted');
      if (compile.code === 125)
        throw new ProviderError(`docker could not start: ${compile.stderr.slice(0, 500)}`);
      compileOutput = capText(compile.stdout + compile.stderr, limits.outputReturnBytes).text;
      if (compile.code !== 0) {
        const timedOut = compile.code === 137 || compile.timedOut;
        const error: ProviderResult = {
          outcome: 'compile_error',
          stdout: '',
          stderr: '',
          compileOutput: timedOut
            ? `${compileOutput}\nCompilation timed out.`.trim()
            : compileOutput,
          exitCode: compile.code,
          timeMs: null,
          memoryKb: null,
          truncated: false,
        };
        return { output: compileOutput, error };
      }
    }
    return { output: compileOutput, error: null };
  }

  /** Runs the compiled program once, in a fresh container, with `stdin`. */
  private async runOne(
    dir: string,
    spec: DockerLanguageSpec,
    limits: RunLimits,
    stdin: string,
    compileOutput: string,
    signal: AbortSignal | undefined,
  ): Promise<ProviderResult> {
    const name = `pc-run-${randomUUID()}`;
    const memory = `${Math.floor(limits.memoryKb / 1024)}m`;
    const cpuSoft = Math.ceil(limits.cpuMs / 1000);
    // Soft CPU limit → SIGXCPU (exit 152), hard limit 1 s later → SIGKILL as a backstop.
    const script = [
      `ulimit -St ${cpuSoft}`,
      `ulimit -Ht ${cpuSoft + 1}`,
      'start=$(date +%s%N)',
      spec.run,
      'code=$?',
      'end=$(date +%s%N)',
      'peak=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo -)',
      "oom=$(sed -n 's/^oom_kill //p' /sys/fs/cgroup/memory.events 2>/dev/null)",
      `printf '\\n${MARKER} %s %s %s %s\\n' "$code" "$peak" "\${oom:-0}" "$((end - start))" >&2`,
    ].join('\n');

    const run = await runProc(
      'docker',
      [
        ...baseArgs(name, limits.processes),
        '--memory',
        memory,
        '--memory-swap',
        memory,
        '--tmpfs',
        '/tmp:rw,size=16m',
        '-v',
        `${dir}:/box:ro`,
        spec.image,
        'sh',
        '-c',
        script,
      ],
      {
        stdin,
        // Leave room for our status line beyond what we return.
        captureBytes: limits.outputReturnBytes + 4096,
        killBytes: limits.outputKillBytes,
        timeoutMs: limits.wallMs + HOST_GRACE_MS,
        kill: () => dockerKill(name),
        signal,
      },
    );
    if (run.aborted) throw new ProviderError('aborted');
    if (run.code === 125)
      throw new ProviderError(`docker could not start: ${run.stderr.slice(0, 500)}`);

    const parsed = parseRunStderr(run.stderr);
    const stdout = capText(run.stdout, limits.outputReturnBytes);
    const stderr = capText(parsed.stderr, limits.outputReturnBytes);
    const timeMs = parsed.elapsedNs === null ? null : Number(parsed.elapsedNs / 1_000_000n);
    const base = {
      stdout: stdout.text,
      stderr: stderr.text,
      compileOutput,
      timeMs,
      memoryKb: parsed.peakBytes === null ? null : Math.round(parsed.peakBytes / 1024),
      truncated: stdout.truncated || stderr.truncated || run.overflow,
    };

    if (run.overflow) return { ...base, outcome: 'output_limit', exitCode: null };
    if (run.timedOut)
      return { ...base, outcome: 'time_limit', exitCode: null, timeMs: limits.wallMs };
    const code = parsed.exitCode;
    if (parsed.oomKills > 0) return { ...base, outcome: 'memory_limit', exitCode: code };
    // 152 = 128 + SIGXCPU; 137 without an OOM kill = the hard CPU limit's SIGKILL.
    if (code === 152 || code === 137) return { ...base, outcome: 'time_limit', exitCode: code };
    // 153 = 128 + SIGXFSZ: tried to write a file past the size limit.
    if (code === 153) return { ...base, outcome: 'output_limit', exitCode: code };
    if (code === null) {
      // No status line: the whole container died (e.g. OOM took the shell too).
      if (run.code === 137) return { ...base, outcome: 'memory_limit', exitCode: null };
      throw new ProviderError(`run container exited ${run.code} without a status line`);
    }
    // Managed runtimes hit their own heap cap before the cgroup's; that is still a memory limit.
    if (code !== 0 && RUNTIME_OOM.test(parsed.stderr))
      return { ...base, outcome: 'memory_limit', exitCode: code };
    return { ...base, outcome: code === 0 ? 'ok' : 'runtime_error', exitCode: code };
  }
}
