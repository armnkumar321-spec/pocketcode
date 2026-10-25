import { describe, expect, it } from 'vitest';
import { defaultFileName, validateFileName, validateProjectName } from './files';

describe('validateFileName', () => {
  it('accepts normal names', () => {
    expect(validateFileName('main.cpp')).toBeNull();
    expect(validateFileName('  input 1.txt ')).toBeNull();
    expect(validateFileName('हल.py')).toBeNull();
  });
  it('rejects bad names', () => {
    expect(validateFileName('  ')).toBe('empty');
    expect(validateFileName('a/b.cpp')).toBe('invalid_chars');
    expect(validateFileName('a\\b')).toBe('invalid_chars');
    expect(validateFileName('a\nb')).toBe('invalid_chars');
    expect(validateFileName('..')).toBe('reserved');
    expect(validateFileName('x'.repeat(101))).toBe('too_long');
  });
});

describe('validateProjectName', () => {
  it('allows slashes but not empty or long names', () => {
    expect(validateProjectName('DSA / arrays')).toBeNull();
    expect(validateProjectName('')).toBe('empty');
    expect(validateProjectName('x'.repeat(61))).toBe('too_long');
  });
});

describe('defaultFileName', () => {
  it('uses Main.java for Java and main.<ext> otherwise', () => {
    expect(defaultFileName('java')).toBe('Main.java');
    expect(defaultFileName('cpp17')).toBe('main.cpp');
    expect(defaultFileName('typescript')).toBe('main.ts');
  });
});
