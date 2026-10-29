/**
 * Turns the small TeX subset used in statements ($...$) into readable Unicode text, so we do not
 * ship a math renderer (KaTeX is ~70 KB gz plus fonts) for `10^{18}` and `a_1 \dots a_n`.
 * Anything it does not know stays as written, minus the dollar signs.
 */
const SYMBOLS: Record<string, string> = {
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  cdot: '·',
  times: '×',
  dots: '…',
  ldots: '…',
  cdots: '⋯',
  pi: 'π',
  infty: '∞',
  to: '→',
  lfloor: '⌊',
  rfloor: '⌋',
  lceil: '⌈',
  rceil: '⌉',
  sum: 'Σ',
  pm: '±',
};

const SUP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  k: 'ᵏ',
  m: 'ᵐ',
  x: 'ˣ',
};
const SUB: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  a: 'ₐ',
  e: 'ₑ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

/** Maps every character, or falls back to `^(...)` / `_(...)` when one has no Unicode form. */
function script(text: string, table: Record<string, string>, mark: string): string {
  const chars = [...text];
  return chars.every((c) => table[c]) ? chars.map((c) => table[c]).join('') : `${mark}(${text})`;
}

export function texToText(tex: string): string {
  return tex
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\(?:,|;|quad)/g, ' ')
    .replace(/\\([a-zA-Z]+)/g, (m, name: string) => SYMBOLS[name] ?? m)
    .replace(/\^\{([^}]*)\}/g, (_m, s: string) => script(s, SUP, '^'))
    .replace(/\^(\w)/g, (_m, s: string) => script(s, SUP, '^'))
    .replace(/_\{([^}]*)\}/g, (_m, s: string) => script(s, SUB, '_'))
    .replace(/_(\w)/g, (_m, s: string) => script(s, SUB, '_'))
    .replace(/\\\\/g, '\\');
}

/** Replaces inline `$...$` math in Markdown with readable text; code spans are left alone. */
export function renderInlineMath(md: string): string {
  return md
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.startsWith('`')
        ? part
        : part.replace(/\$([^$\n]+)\$/g, (_m, tex: string) => texToText(tex)),
    )
    .join('');
}
