import { describe, expect, it } from 'vitest';
import { LANGUAGES, getLanguage, isLanguageId, languageFromFileName } from './languages';

describe('language registry', () => {
  it('covers the six MVP languages with unique ids and extensions', () => {
    expect(LANGUAGES.map((l) => l.id).sort()).toEqual(
      ['c', 'cpp17', 'java', 'javascript', 'python3', 'typescript'].sort(),
    );
    expect(new Set(LANGUAGES.map((l) => l.fileExt)).size).toBe(LANGUAGES.length);
  });

  it('looks up by id and rejects unknown ids', () => {
    expect(getLanguage('python3').fileExt).toBe('py');
    expect(isLanguageId('cpp17')).toBe(true);
    expect(isLanguageId('rust')).toBe(false);
    expect(() => getLanguage('rust' as never)).toThrow();
  });

  it('maps file names to languages', () => {
    expect(languageFromFileName('main.cpp')?.id).toBe('cpp17');
    expect(languageFromFileName('a.CC')?.id).toBe('cpp17');
    expect(languageFromFileName('Main.java')?.id).toBe('java');
    expect(languageFromFileName('sol.py')?.id).toBe('python3');
    expect(languageFromFileName('README')).toBeNull();
    expect(languageFromFileName('notes.txt')).toBeNull();
  });
});
