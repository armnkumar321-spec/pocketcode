import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/** Colours come from CSS variables, so one theme serves light and dark. Size lives in setup.ts. */
export const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--pc-surface)',
    color: 'var(--pc-text)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    overscrollBehavior: 'contain',
  },
  '.cm-content': {
    caretColor: 'var(--pc-accent)',
    // Room to scroll the last lines above the toolbar and console sheet.
    paddingBottom: '30vh',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--pc-surface-2)',
    color: 'var(--pc-muted)',
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 6px 0 4px', minWidth: '2ch' },
  '.cm-activeLine': { backgroundColor: 'var(--pc-active-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--pc-border)', color: 'var(--pc-text)' },
  '.cm-content ::selection': { backgroundColor: 'var(--pc-selection)' },
  '&.cm-focused .cm-matchingBracket': {
    backgroundColor: 'var(--pc-match)',
    outline: '1px solid var(--pc-muted)',
  },
  '&.cm-focused .cm-nonmatchingBracket': { color: 'var(--pc-danger)' },
  '.cm-searchMatch': { backgroundColor: 'var(--pc-match)' },
  '.cm-searchMatch-selected': { outline: '2px solid var(--pc-accent)' },
  '.cm-foldPlaceholder': {
    backgroundColor: 'var(--pc-surface-2)',
    border: '1px solid var(--pc-border)',
    color: 'var(--pc-muted)',
    padding: '0 6px',
  },
  '.cm-panels': { backgroundColor: 'var(--pc-surface)', color: 'var(--pc-text)' },
  '.cm-panels-top': { borderBottom: '1px solid var(--pc-border)' },
  '.pc-search': { display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px' },
  '.pc-search-row': { display: 'flex', alignItems: 'center', gap: '2px' },
  '.pc-search-row[hidden]': { display: 'none' },
  '.pc-search-input': {
    flex: '1',
    minWidth: '0',
    height: '44px',
    fontSize: '16px',
    padding: '0 10px',
    borderRadius: '8px',
    border: '1px solid var(--pc-border)',
    backgroundColor: 'var(--pc-surface-2)',
    color: 'var(--pc-text)',
  },
  '.pc-search-btn': {
    minWidth: '44px',
    height: '44px',
    borderRadius: '8px',
    fontSize: '17px',
    color: 'var(--pc-text)',
    background: 'none',
    border: 'none',
  },
  '.pc-search-btn[aria-pressed="true"]': {
    color: 'var(--pc-accent)',
    backgroundColor: 'var(--pc-surface-2)',
  },
  '.pc-search-text': { fontSize: '14px', padding: '0 8px', fontWeight: '600' },
  '.pc-search-count': {
    fontSize: '12px',
    color: 'var(--pc-muted)',
    padding: '0 4px',
    whiteSpace: 'nowrap',
  },
});

const highlightStyle = HighlightStyle.define([
  {
    tag: [
      t.keyword,
      t.controlKeyword,
      t.moduleKeyword,
      t.operatorKeyword,
      t.definitionKeyword,
      t.modifier,
      t.self,
    ],
    color: 'var(--pc-syn-keyword)',
  },
  { tag: [t.string, t.special(t.string), t.character, t.regexp], color: 'var(--pc-syn-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--pc-syn-number)' },
  {
    tag: [t.comment, t.lineComment, t.blockComment],
    color: 'var(--pc-syn-comment)',
    fontStyle: 'italic',
  },
  {
    tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)],
    color: 'var(--pc-syn-type)',
  },
  {
    tag: [
      t.function(t.variableName),
      t.function(t.propertyName),
      t.function(t.definition(t.variableName)),
    ],
    color: 'var(--pc-syn-fn)',
  },
  {
    tag: [t.processingInstruction, t.meta, t.macroName, t.annotation],
    color: 'var(--pc-syn-meta)',
  },
  {
    tag: [t.operator, t.compareOperator, t.logicOperator, t.arithmeticOperator],
    color: 'var(--pc-syn-op)',
  },
  { tag: t.invalid, color: 'var(--pc-danger)' },
]);

export const syntaxTheme = syntaxHighlighting(highlightStyle);
