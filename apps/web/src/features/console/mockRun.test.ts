import { describe, expect, it } from 'vitest';
import { mockRun } from './mockRun';

describe('mockRun', () => {
  it('says plainly that nothing ran and echoes stdin', async () => {
    const r = await mockRun(
      { languageId: 'cpp17', fileName: 'main.cpp', source: 'a\nb', stdin: '2 3' },
      0,
    );
    expect(r.outcome).toBe('ok');
    expect(r.mock).toBe(true);
    expect(r.stdout).toContain('no code was executed');
    expect(r.stdout).toContain('2 lines');
    expect(r.stdout).toContain('2 3');
  });

  it('reports a compile error with file and line for the marker', async () => {
    const r = await mockRun(
      {
        languageId: 'python3',
        fileName: 'main.py',
        source: 'x = 1\n# MOCK_COMPILE_ERROR\n',
        stdin: '',
      },
      0,
    );
    expect(r.outcome).toBe('compile_error');
    expect(r.compileOutput).toMatch(/^main\.py:2:1: error/);
  });
});
