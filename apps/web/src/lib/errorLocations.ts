export type ErrorPart = { text: string } | { text: string; line: number; col: number | null };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Splits compiler/runtime output into plain text and tappable locations in `fileName`
 * (Blueprint §11: errors tappable → jump to line). Recognises:
 *   gcc/g++  `main.cpp:5:3: error`      javac `Main.java:5: error`
 *   node     `at … (/box/main.js:3:9)`  python `File "main.py", line 3`
 */
export function splitErrorLocations(output: string, fileName: string): ErrorPart[] {
  if (!output || !fileName) return output ? [{ text: output }] : [];
  const f = escape(fileName);
  const pattern = new RegExp(
    `(?:(?<=^|[\\s("'/])(?:file://)?(?:[\\w.-]*/)*${f}:(\\d+)(?::(\\d+))?)|(?:File "(?:[^"\\n]*/)?${f}", line (\\d+))`,
    'gm',
  );
  const parts: ErrorPart[] = [];
  let last = 0;
  for (const m of output.matchAll(pattern)) {
    const line = Number(m[1] ?? m[3]);
    if (!line) continue;
    if (m.index > last) parts.push({ text: output.slice(last, m.index) });
    parts.push({ text: m[0], line, col: m[2] ? Number(m[2]) : null });
    last = m.index + m[0].length;
  }
  if (last < output.length) parts.push({ text: output.slice(last) });
  return parts;
}

export const isLocation = (p: ErrorPart): p is { text: string; line: number; col: number | null } =>
  'line' in p;
