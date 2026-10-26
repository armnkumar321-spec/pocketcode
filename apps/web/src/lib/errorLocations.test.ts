import { describe, expect, it } from 'vitest';
import { isLocation, splitErrorLocations } from './errorLocations';

const locs = (out: string, file: string) =>
  splitErrorLocations(out, file)
    .filter(isLocation)
    .map((p) => [p.line, p.col]);

describe('splitErrorLocations', () => {
  it('finds gcc and javac locations', () => {
    expect(
      locs("main.cpp:5:3: error: 'x' was not declared\nmain.cpp:9:1: note: here", 'main.cpp'),
    ).toEqual([
      [5, 3],
      [9, 1],
    ]);
    expect(locs('Main.java:7: error: incompatible types', 'Main.java')).toEqual([[7, null]]);
  });

  it('finds node stack frames and python tracebacks', () => {
    expect(locs('Error: boom\n    at Object.<anonymous> (/box/main.js:3:9)', 'main.js')).toEqual([
      [3, 9],
    ]);
    expect(locs('    at file:///box/main.ts:12:5', 'main.ts')).toEqual([[12, 5]]);
    expect(
      locs('Traceback:\n  File "/box/main.py", line 4, in <module>\nValueError', 'main.py'),
    ).toEqual([[4, null]]);
  });

  it('ignores other files and keeps all text', () => {
    const out = 'util.cpp:3:1: error\nmymain.cpp:2:1: error\nmain.cpp:8:2: error';
    expect(locs(out, 'main.cpp')).toEqual([[8, 2]]);
    expect(
      splitErrorLocations(out, 'main.cpp')
        .map((p) => p.text)
        .join(''),
    ).toBe(out);
  });

  it('escapes file names', () => {
    expect(locs('a+b.c:1:1: error', 'a+b.c')).toEqual([[1, 1]]);
    expect(locs('axb.c:1:1: error', 'a.b.c')).toEqual([]);
  });
});
