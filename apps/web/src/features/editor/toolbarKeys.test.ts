import { describe, expect, it } from 'vitest';
import { cpp } from '@codemirror/lang-cpp';
import { EditorSelection, EditorState, Transaction, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { baseExtensions } from './cm-extensions/setup';
import { DEFAULT_TOOLBAR_KEYS, insertIndent, insertSymbol, toolbarKeysFor } from './toolbarKeys';

/** Minimal stand-in for EditorView: enough for state-level commands, no DOM layout. */
function fakeView(doc: string, cursor = doc.length) {
  let state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: [
      baseExtensions(
        {
          wordWrap: true,
          tabSize: 4,
          fontSize: 16,
          lineHeight: 1.5,
          ariaLabel: 'test',
          keysHint: '',
        },
        () => {},
      ),
      cpp(),
    ],
  });
  const view = {
    get state() {
      return state;
    },
    dispatch(...specs: (Transaction | TransactionSpec)[]) {
      const first = specs[0];
      const tr =
        first instanceof Transaction ? first : state.update(...(specs as TransactionSpec[]));
      state = tr.state;
    },
  };
  return view as unknown as EditorView & { state: EditorState };
}

const key = (id: string) => {
  const k = DEFAULT_TOOLBAR_KEYS.find((k) => k.id === id);
  if (!k) throw new Error(`no key ${id}`);
  return k;
};

describe('toolbar keys', () => {
  it('provides every key the spec lists', () => {
    const ids = DEFAULT_TOOLBAR_KEYS.map((k) => k.id);
    for (const s of 'tab ( ) { } [ ] ; < > = " \' & | ! + - * / % _ : left right up down undo'.split(
      ' ',
    )) {
      expect(ids).toContain(s);
    }
  });

  it('auto-closes brackets and steps over the closing one', () => {
    const view = fakeView('f');
    insertSymbol(view, '(');
    expect(view.state.doc.toString()).toBe('f()');
    expect(view.state.selection.main.head).toBe(2);
    insertSymbol(view, ')');
    expect(view.state.doc.toString()).toBe('f()');
    expect(view.state.selection.main.head).toBe(3);
  });

  it('inserts plain symbols at the cursor and replaces a selection', () => {
    const view = fakeView('a b', 1);
    key(';').run(view);
    expect(view.state.doc.toString()).toBe('a; b');
    view.dispatch({ selection: EditorSelection.range(0, 1) });
    key('_').run(view);
    expect(view.state.doc.toString()).toBe('_; b');
  });

  it('Tab inserts four spaces', () => {
    const view = fakeView('');
    insertIndent(view);
    expect(view.state.doc.toString()).toBe('    ');
  });

  it('re-indents a closing brace like a typed one', () => {
    const view = fakeView('int main() {\n        ');
    insertSymbol(view, '}');
    expect(view.state.doc.toString()).toBe('int main() {\n}');
  });

  it('undo and redo revert toolbar insertions', () => {
    const view = fakeView('x');
    key('+').run(view);
    expect(view.state.doc.toString()).toBe('x+');
    key('undo').run(view);
    expect(view.state.doc.toString()).toBe('x');
    key('redo').run(view);
    expect(view.state.doc.toString()).toBe('x+');
  });

  it('filters keys by saved ids and ignores unknown ones', () => {
    expect(toolbarKeysFor(null)).toBe(DEFAULT_TOOLBAR_KEYS);
    expect(toolbarKeysFor(['undo', 'nope', '(']).map((k) => k.id)).toEqual(['undo', '(']);
  });
});
