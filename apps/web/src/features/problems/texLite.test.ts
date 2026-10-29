import { describe, expect, it } from 'vitest';
import { renderInlineMath, texToText } from './texLite';

describe('texLite', () => {
  it('renders the statement math we use', () => {
    expect(texToText('-10^{18} \\le a, b \\le 10^{18}')).toBe('-10¹⁸ ≤ a, b ≤ 10¹⁸');
    expect(texToText('a_1 \\dots a_n')).toBe('a₁ … aₙ');
    expect(texToText('2 \\cdot 10^5')).toBe('2 · 10⁵');
    expect(texToText('1\\,000\\,000\\,007')).toBe('1 000 000 007');
    expect(texToText('F = C \\cdot 9/5 + 32')).toBe('F = C · 9/5 + 32');
  });

  it('falls back visibly for characters without a Unicode form', () => {
    expect(texToText('x^{y}')).toBe('x^(y)');
    expect(texToText('\\unknown')).toBe('\\unknown');
  });

  it('only touches $...$ outside code spans', () => {
    expect(renderInlineMath('Print `$x$` and $n \\le 5$.')).toBe('Print `$x$` and n ≤ 5.');
    expect(renderInlineMath('Costs $5 and $6 dollars')).toBe('Costs 5 and 6 dollars');
  });
});
