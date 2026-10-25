import { describe, expect, it } from 'vitest';
import { parsePrefs } from './prefs';

describe('parsePrefs', () => {
  it('fills defaults from nothing', () => {
    expect(parsePrefs(undefined)).toEqual({
      editor: {
        fontSize: 16,
        lineHeight: 1.55,
        theme: 'system',
        tabSize: 4,
        wordWrap: null,
        toolbarKeys: null,
      },
      locale: 'en',
    });
  });

  it('keeps valid values and replaces invalid ones field by field', () => {
    const p = parsePrefs({
      editor: { fontSize: 20, tabSize: 3, theme: 'neon', wordWrap: false },
      locale: 'hi',
    });
    expect(p.editor.fontSize).toBe(20);
    expect(p.editor.tabSize).toBe(4);
    expect(p.editor.theme).toBe('system');
    expect(p.editor.wordWrap).toBe(false);
    expect(p.locale).toBe('hi');
  });

  it('survives junk', () => {
    expect(parsePrefs('nope').locale).toBe('en');
    expect(parsePrefs({ editor: 5 }).editor.fontSize).toBe(16);
  });
});
