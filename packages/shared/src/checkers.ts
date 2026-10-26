/**
 * Output checkers (Blueprint §10): the judge compares program output with the expected output
 * in our code, never inside the sandbox.
 *
 * - exact: line by line, ignoring trailing spaces on each line, CR/LF differences and trailing
 *   blank lines (what contestants expect from "exact" judges).
 * - token: whitespace-separated tokens must match one for one.
 * - float: like token, but tokens that are both numbers match within an absolute or relative
 *   epsilon (default 1e-6).
 */
export type CheckerKind = 'exact' | 'token' | 'float';
export const CHECKER_KINDS: readonly CheckerKind[] = ['exact', 'token', 'float'];

export interface CheckResult {
  ok: boolean;
  /** Short, user-safe description of the first difference (only shown for sample tests). */
  message?: string;
}

const DEFAULT_EPSILON = 1e-6;
const EXCERPT = 40;

const excerpt = (s: string | undefined) =>
  s === undefined ? '(nothing)' : s.length > EXCERPT ? `${s.slice(0, EXCERPT)}…` : s;

function lines(text: string): string[] {
  const out = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''));
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

const tokens = (text: string): string[] => text.split(/\s+/).filter(Boolean);

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function checkExact(expected: string, actual: string): CheckResult {
  const e = lines(expected);
  const a = lines(actual);
  const n = Math.max(e.length, a.length);
  for (let i = 0; i < n; i++) {
    if (e[i] !== a[i]) {
      return {
        ok: false,
        message: `Line ${i + 1}: expected "${excerpt(e[i])}", got "${excerpt(a[i])}"`,
      };
    }
  }
  return { ok: true };
}

function checkTokens(expected: string, actual: string, epsilon: number | null): CheckResult {
  const e = tokens(expected);
  const a = tokens(actual);
  const n = Math.max(e.length, a.length);
  for (let i = 0; i < n; i++) {
    const x = e[i];
    const y = a[i];
    if (x === y) continue;
    if (
      epsilon !== null &&
      x !== undefined &&
      y !== undefined &&
      NUMBER.test(x) &&
      NUMBER.test(y)
    ) {
      const ex = Number(x);
      const ac = Number(y);
      const diff = Math.abs(ex - ac);
      if (diff <= epsilon || diff <= epsilon * Math.abs(ex)) continue;
    }
    return { ok: false, message: `Token ${i + 1}: expected "${excerpt(x)}", got "${excerpt(y)}"` };
  }
  return { ok: true };
}

export function check(
  kind: CheckerKind,
  expected: string,
  actual: string,
  epsilon = DEFAULT_EPSILON,
): CheckResult {
  switch (kind) {
    case 'exact':
      return checkExact(expected, actual);
    case 'token':
      return checkTokens(expected, actual, null);
    case 'float':
      return checkTokens(expected, actual, epsilon);
  }
}
