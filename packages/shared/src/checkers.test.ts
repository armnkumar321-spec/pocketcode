import { describe, expect, it } from 'vitest';
import { check } from './checkers';

describe('exact checker', () => {
  it('ignores CRLF, trailing spaces and trailing blank lines', () => {
    expect(check('exact', '1 2\n3\n', '1 2  \r\n3\r\n\r\n').ok).toBe(true);
    expect(check('exact', 'a', 'a\n\n\n').ok).toBe(true);
  });

  it('is strict about inner whitespace, line breaks and leading spaces', () => {
    expect(check('exact', '1 2', '1  2').ok).toBe(false);
    expect(check('exact', '1 2', '1\n2').ok).toBe(false);
    expect(check('exact', 'x', ' x').ok).toBe(false);
  });

  it('describes the first differing line', () => {
    expect(check('exact', 'ok\nyes\n', 'ok\nno\n')).toEqual({
      ok: false,
      message: 'Line 2: expected "yes", got "no"',
    });
    expect(check('exact', 'a\nb', 'a').message).toBe('Line 2: expected "b", got "(nothing)"');
  });
});

describe('token checker', () => {
  it('accepts any whitespace layout', () => {
    expect(check('token', '1 2 3\n', '1\n2\t3').ok).toBe(true);
  });
  it('rejects missing, extra or different tokens', () => {
    expect(check('token', '1 2', '1').message).toBe('Token 2: expected "2", got "(nothing)"');
    expect(check('token', '1 2', '1 2 3').ok).toBe(false);
    expect(check('token', 'YES', 'yes').ok).toBe(false);
    expect(check('token', '1.0', '1').ok).toBe(false);
  });
});

describe('float checker', () => {
  it('accepts numbers within absolute or relative epsilon', () => {
    expect(check('float', '3.141593', '3.1415926').ok).toBe(true);
    expect(check('float', '1000000000', '1000000000.5').ok).toBe(true);
    expect(check('float', '0.5', '0.5000001').ok).toBe(true);
    expect(check('float', '1e-3', '0.001').ok).toBe(true);
  });
  it('rejects numbers outside epsilon and still compares words exactly', () => {
    expect(check('float', '0.5', '0.51').ok).toBe(false);
    expect(check('float', 'area 2.5', 'Area 2.5').ok).toBe(false);
    expect(check('float', '1.5', '1.5', 0).ok).toBe(true);
    expect(check('float', '1.5', 'nan').ok).toBe(false);
  });
  it('allows a custom epsilon', () => {
    expect(check('float', '1.00', '1.04', 0.05).ok).toBe(true);
    expect(check('float', '1.00', '1.04', 0.01).ok).toBe(false);
  });
});
