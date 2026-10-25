import { describe, expect, it } from 'vitest';
import { en } from './en';
import { hi } from './hi';
import { relativeTime, translate } from './index';

describe('i18n', () => {
  it('interpolates and keeps unknown placeholders', () => {
    expect(translate('en', 'projects.deleted', { name: 'DSA' })).toBe('Deleted “DSA”');
    expect(translate('en', 'search.count', { n: 1 })).toBe('1 of {total}');
    expect(translate('hi', 'search.count', { n: 2, total: 5 })).toBe('5 में से 2');
  });

  it('keeps every placeholder in the Hindi strings', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(vars(hi[key]), key).toEqual(vars(en[key]));
    }
  });

  it('formats relative times', () => {
    expect(relativeTime('en', 0, 120_000)).toBe('2 minutes ago');
    expect(relativeTime('en', 0, 3_000)).toBe('3 seconds ago');
  });
});
