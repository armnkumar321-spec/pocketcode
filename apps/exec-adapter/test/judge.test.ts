import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RUN_LIMITS, type ProviderResult, type SubmitJob } from '@pocketcode/shared';
import { DockerSandboxProvider } from '../src/docker/dockerProvider';
import { judge } from '../src/judge';
import type { ExecutionProvider } from '../src/provider';
import { dockerReady } from './support';

const ok = (stdout: string, extra: Partial<ProviderResult> = {}): ProviderResult => ({
  outcome: 'ok',
  stdout,
  stderr: '',
  compileOutput: '',
  exitCode: 0,
  timeMs: 5,
  memoryKb: 1000,
  truncated: false,
  ...extra,
});

/** Answers each input with `answer(input)`; records how many tests actually ran. */
function fakeProvider(answer: (input: string, i: number) => ProviderResult) {
  const ran: number[] = [];
  const provider: ExecutionProvider = {
    name: 'fake',
    health: async () => true,
    run: async () => ok(''),
    runBatch: async (_req, inputs, onEach) => {
      const out: ProviderResult[] = [];
      for (let i = 0; i < inputs.length; i++) {
        const r = answer(inputs[i]!, i);
        ran.push(i);
        out.push(r);
        if (onEach(i, r) === 'stop' || r.outcome === 'compile_error') break;
      }
      return out;
    },
  };
  return { provider, ran };
}

const job = (tests: SubmitJob['tests'], checker: SubmitJob['checker'] = 'exact'): SubmitJob => ({
  submissionId: 's1',
  languageId: 'python3',
  fileName: 'main.py',
  source: 'print(1)',
  limits: { ...RUN_LIMITS },
  checker,
  floatEpsilon: 1e-6,
  tests,
});

const tests = [
  { ordinal: 1, isSample: true, input: '1', expectedOutput: '2\n' },
  { ordinal: 2, isSample: false, input: '2', expectedOutput: '4\n' },
  { ordinal: 3, isSample: false, input: '3', expectedOutput: '6\n' },
];

describe('judge', () => {
  it('accepts when every test passes and reports each one', async () => {
    const { provider } = fakeProvider((input) => ok(`${Number(input) * 2}\n`));
    const outcome = await judge(provider, job(tests));
    expect(outcome.verdict).toBe('AC');
    expect(outcome.results.map((r) => [r.ordinal, r.verdict])).toEqual([
      [1, 'AC'],
      [2, 'AC'],
      [3, 'AC'],
    ]);
  });

  it('stops at the first failure and never echoes hidden output', async () => {
    const { provider, ran } = fakeProvider((input) =>
      ok(input === '2' ? 'wrong\n' : `${Number(input) * 2}\n`),
    );
    const outcome = await judge(provider, job(tests));
    expect(outcome.verdict).toBe('WA');
    expect(ran).toEqual([0, 1]);
    const hidden = outcome.results.find((r) => r.ordinal === 2)!;
    expect(hidden).toEqual({ ordinal: 2, verdict: 'WA', timeMs: 5, memoryKb: 1000 });
    expect(hidden).not.toHaveProperty('stdoutExcerpt');
    expect(hidden).not.toHaveProperty('message');
  });

  it('explains sample failures with an excerpt and the checker message', async () => {
    const { provider } = fakeProvider(() => ok('3\n'));
    const outcome = await judge(provider, job(tests));
    expect(outcome.results[0]).toMatchObject({
      verdict: 'WA',
      stdoutExcerpt: '3\n',
      message: 'Line 1: expected "2", got "3"',
    });
  });

  it('maps resource limits and compile errors to verdicts', async () => {
    for (const [outcome, verdict] of [
      ['time_limit', 'TLE'],
      ['memory_limit', 'MLE'],
      ['runtime_error', 'RE'],
      ['output_limit', 'RE'],
    ] as const) {
      const { provider } = fakeProvider(() => ok('', { outcome }));
      expect((await judge(provider, job(tests))).verdict).toBe(verdict);
    }
    const { provider } = fakeProvider(() =>
      ok('', { outcome: 'compile_error', compileOutput: 'main.py: nope' }),
    );
    expect(await judge(provider, job(tests))).toEqual({
      verdict: 'CE',
      compileOutput: 'main.py: nope',
      results: [],
    });
  });

  it('uses the problem checker (token and float tolerate layout and rounding)', async () => {
    const t = [{ ordinal: 1, isSample: true, input: '', expectedOutput: '1.0000000 2\n' }];
    const { provider } = fakeProvider(() => ok('1.00000001\n2'));
    expect((await judge(provider, job(t, 'float'))).verdict).toBe('AC');
    expect((await judge(provider, job(t, 'exact'))).verdict).toBe('WA');
  });
});

/** A real seed problem through the real sandbox: accepted, wrong answer, time limit. */
const problemDir = fileURLToPath(
  new URL('../../../content/problems/sum-of-two/tests/', import.meta.url),
);
const haveTests = (() => {
  try {
    return readdirSync(problemDir).some((n) => n.endsWith('.in'));
  } catch {
    return false;
  }
})();

describe.skipIf(!dockerReady || !haveTests)('judge with the Docker sandbox on "sum-of-two"', () => {
  const names = haveTests
    ? readdirSync(problemDir)
        .filter((n) => n.endsWith('.in'))
        .sort()
    : [];
  const realTests: SubmitJob['tests'] = names.map((n, i) => ({
    ordinal: i + 1,
    isSample: n.startsWith('sample-'),
    input: readFileSync(problemDir + n, 'utf8'),
    expectedOutput: readFileSync(problemDir + n.replace(/\.in$/, '.out'), 'utf8'),
  }));
  const provider = dockerReady ? new DockerSandboxProvider('test') : null;
  const submit = (source: string) =>
    judge(provider!, {
      ...job(realTests, 'exact'),
      languageId: 'python3',
      source,
      tests: realTests,
    });

  it('accepts a correct solution (big integers included)', async () => {
    const outcome = await submit('a, b = map(int, input().split())\nprint(a + b)');
    expect(outcome.verdict).toBe('AC');
    expect(outcome.results).toHaveLength(realTests.length);
  });

  it('rejects an overflowing C++ solution as WA on a hidden test', async () => {
    const outcome = await judge(provider!, {
      ...job(realTests, 'exact'),
      languageId: 'cpp17',
      fileName: 'main.cpp',
      source:
        '#include <cstdio>\nint main(){long long a,b;scanf("%lld %lld",&a,&b);int s=a+b;printf("%d\\n",s);}',
    });
    expect(outcome.verdict).toBe('WA');
    const failed = outcome.results.at(-1)!;
    expect(failed.verdict).toBe('WA');
  });

  it('reports TLE for a solution that never finishes', async () => {
    const outcome = await submit('while True:\n    pass');
    expect(outcome.verdict).toBe('TLE');
    expect(outcome.results).toHaveLength(1);
  });
});
