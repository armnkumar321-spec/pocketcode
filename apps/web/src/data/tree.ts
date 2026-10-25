import type { FileRecord } from './db';

export interface TreeNode {
  file: FileRecord;
  depth: number;
  children: TreeNode[];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Folders first, then natural name order ("a2" before "a10"). */
export function compareEntries(a: FileRecord, b: FileRecord): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  return collator.compare(a.name, b.name);
}

/** Builds the explorer tree from a flat list. Orphans (parent missing) are shown at the root. */
export function buildTree(files: readonly FileRecord[]): TreeNode[] {
  const ids = new Set(files.map((f) => f.id));
  const byParent = new Map<string | null, FileRecord[]>();
  for (const f of files) {
    const parent = f.parentId && ids.has(f.parentId) ? f.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(f);
    byParent.set(parent, list);
  }
  const visit = (parent: string | null, depth: number, seen: Set<string>): TreeNode[] =>
    (byParent.get(parent) ?? [])
      .sort(compareEntries)
      .filter((f) => !seen.has(f.id))
      .map((file) => {
        seen.add(file.id);
        return {
          file,
          depth,
          children: file.kind === 'folder' ? visit(file.id, depth + 1, seen) : [],
        };
      });
  return visit(null, 0, new Set());
}

/** Flattens a tree into visible rows, skipping children of collapsed folders. */
export function visibleRows(tree: TreeNode[], collapsed: ReadonlySet<string>): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      out.push(n);
      if (n.file.kind === 'folder' && !collapsed.has(n.file.id)) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/** All ids under (and including) `rootId`. */
export function descendantIds(files: readonly FileRecord[], rootId: string): string[] {
  const out = [rootId];
  for (let i = 0; i < out.length; i++) {
    for (const f of files) if (f.parentId === out[i]) out.push(f.id);
  }
  return out;
}

/** "main.cpp" → "main (1).cpp", "notes" → "notes (1)", avoiding every name in `taken`. */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 1; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}
