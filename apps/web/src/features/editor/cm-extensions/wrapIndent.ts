import { RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';
import { countColumn } from '@codemirror/state';

/** Extra hanging indent for continuation rows, so a wrapped line reads as one line (Blueprint §11). */
const CONTINUATION_COLS = 2;

const cache = new Map<number, Decoration>();
function lineDeco(cols: number): Decoration {
  let deco = cache.get(cols);
  if (!deco) {
    const n = cols + CONTINUATION_COLS;
    deco = Decoration.line({
      attributes: { style: `padding-left: calc(${n}ch + 6px); text-indent: -${n}ch` },
    });
    cache.set(cols, deco);
  }
  return deco;
}

function build(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const tabSize = view.state.tabSize;
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = view.state.doc.lineAt(pos);
      const indent = /^[ \t]*/.exec(line.text)![0];
      builder.add(line.from, line.from, lineDeco(countColumn(indent, tabSize)));
      pos = line.to + 1;
    }
  }
  return builder.finish();
}

/** Wrapped rows start under the line's own indentation plus a small marker indent. */
export const wrapIndent = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged) this.decorations = build(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);
