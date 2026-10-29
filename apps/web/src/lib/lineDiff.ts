export interface DiffLine {
  kind: 'same' | 'mine' | 'theirs';
  text: string;
}

/** Above this many line pairs the LCS table gets too big for a phone; show both whole instead. */
const MAX_CELLS = 4_000_000;

/**
 * A simple line diff (LCS) for the conflict sheet (Blueprint §14). Returns null when the inputs
 * are too large to compare cheaply.
 */
export function lineDiff(mine: string, theirs: string): DiffLine[] | null {
  const a = mine.split('\n');
  const b = theirs.split('\n');
  // Common head and tail first: conflicts usually differ in a few lines.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_CELLS) return null;

  // lcs[i][j] = LCS length of a[start+i..endA) and b[start+j..endB), flattened.
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] =
        a[start + i] === b[start + j]
          ? lcs[(i + 1) * w + j + 1]! + 1
          : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!);
    }
  }

  const out: DiffLine[] = a.slice(0, start).map((text) => ({ kind: 'same' as const, text }));
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      out.push({ kind: 'same', text: a[start + i]! });
      i++;
      j++;
    } else if (j < m && (i === n || lcs[i * w + j + 1]! >= lcs[(i + 1) * w + j]!)) {
      out.push({ kind: 'theirs', text: b[start + j]! });
      j++;
    } else {
      out.push({ kind: 'mine', text: a[start + i]! });
      i++;
    }
  }
  for (let k = endA; k < a.length; k++) out.push({ kind: 'same', text: a[k]! });
  return out;
}
