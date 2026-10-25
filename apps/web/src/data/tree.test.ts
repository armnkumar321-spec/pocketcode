import { describe, expect, it } from 'vitest';
import type { FileRecord } from './db';
import { buildTree, descendantIds, uniqueName, visibleRows } from './tree';

const f = (
  id: string,
  name: string,
  parentId: string | null = null,
  kind: FileRecord['kind'] = 'file',
) => ({ id, name, parentId, kind }) as FileRecord;

describe('tree', () => {
  const files = [
    f('1', 'b10.cpp'),
    f('2', 'b2.cpp'),
    f('3', 'src', null, 'folder'),
    f('4', 'z.py', '3'),
    f('5', 'a', '3', 'folder'),
    f('6', 'orphan.c', 'missing'),
  ];

  it('sorts folders first then naturally, nests children, keeps orphans at the root', () => {
    const tree = buildTree(files);
    expect(tree.map((n) => n.file.name)).toEqual(['src', 'b2.cpp', 'b10.cpp', 'orphan.c']);
    expect(tree[0]!.children.map((n) => [n.file.name, n.depth])).toEqual([
      ['a', 1],
      ['z.py', 1],
    ]);
  });

  it('hides children of collapsed folders', () => {
    const rows = visibleRows(buildTree(files), new Set(['3']));
    expect(rows.map((n) => n.file.name)).toEqual(['src', 'b2.cpp', 'b10.cpp', 'orphan.c']);
  });

  it('finds descendants and unique names', () => {
    expect(descendantIds(files, '3').sort()).toEqual(['3', '4', '5']);
    expect(uniqueName('main.cpp', new Set(['main.cpp', 'main (1).cpp']))).toBe('main (2).cpp');
    expect(uniqueName('notes', new Set(['notes']))).toBe('notes (1)');
    expect(uniqueName('.env', new Set(['.env']))).toBe('.env (1)');
    expect(uniqueName('free', new Set())).toBe('free');
  });
});
