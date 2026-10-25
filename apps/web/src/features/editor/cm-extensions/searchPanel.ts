import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  setSearchQuery,
} from '@codemirror/search';
import type { EditorView, Panel, ViewUpdate } from '@codemirror/view';

export interface SearchLabels {
  find: string;
  replace: string;
  next: string;
  prev: string;
  replaceOne: string;
  replaceAll: string;
  matchCase: string;
  toggleReplace: string;
  close: string;
  count: (n: number, total: number) => string;
  none: string;
}

const MAX_COUNT = 999;

/**
 * Touch-sized find/replace panel (CM's default panel is built for a mouse). All controls are
 * 44 px, inputs use 16 px text, and Enter in the find box goes to the next match.
 */
export function createSearchPanel(view: EditorView, labels: SearchLabels): Panel {
  const el = (tag: 'div' | 'span', className: string, ...children: Node[]) => {
    const node = document.createElement(tag);
    node.className = className;
    node.append(...children);
    return node;
  };
  const button = (text: string, label: string, onClick: () => void, extra = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.className = `pc-search-btn ${extra}`;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.addEventListener('click', onClick);
    return b;
  };
  const input = (label: string, name: string) => {
    const i = document.createElement('input');
    i.type = 'text';
    i.name = name;
    i.className = 'pc-search-input';
    i.placeholder = label;
    i.setAttribute('aria-label', label);
    for (const [k, v] of Object.entries({
      autocapitalize: 'off',
      autocorrect: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
    })) {
      i.setAttribute(k, v);
    }
    i.setAttribute('main-field', name === 'search' ? 'true' : 'false');
    return i;
  };

  const initial = getSearchQuery(view.state);
  const findInput = input(labels.find, 'search');
  findInput.enterKeyHint = 'search';
  findInput.value = initial.search;
  const replaceInput = input(labels.replace, 'replace');
  replaceInput.value = initial.replace;

  const caseBtn = button('Aa', labels.matchCase, () => {
    caseBtn.setAttribute('aria-pressed', String(caseBtn.getAttribute('aria-pressed') !== 'true'));
    commit();
  });
  caseBtn.setAttribute('aria-pressed', String(initial.caseSensitive));
  const count = el('span', 'pc-search-count');
  count.setAttribute('aria-live', 'polite');

  const replaceRow = el(
    'div',
    'pc-search-row',
    replaceInput,
    button(labels.replaceOne, labels.replaceOne, () => replaceNext(view), 'pc-search-text'),
    button(labels.replaceAll, labels.replaceAll, () => replaceAll(view), 'pc-search-text'),
  );
  replaceRow.hidden = !initial.replace;
  const toggleBtn = button('⇄', labels.toggleReplace, () => {
    replaceRow.hidden = !replaceRow.hidden;
    toggleBtn.setAttribute('aria-expanded', String(!replaceRow.hidden));
    if (!replaceRow.hidden) replaceInput.focus();
  });
  toggleBtn.setAttribute('aria-expanded', String(!replaceRow.hidden));

  const findRow = el(
    'div',
    'pc-search-row',
    findInput,
    count,
    button('↑', labels.prev, () => findPrevious(view)),
    button('↓', labels.next, () => findNext(view)),
    caseBtn,
    toggleBtn,
    button('×', labels.close, () => closeSearchPanel(view)),
  );

  const dom = el('div', 'pc-search', findRow, replaceRow);
  dom.setAttribute('role', 'search');

  function commit() {
    const query = new SearchQuery({
      search: findInput.value,
      replace: replaceInput.value,
      caseSensitive: caseBtn.getAttribute('aria-pressed') === 'true',
    });
    if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) });
  }

  function updateCount() {
    const query = getSearchQuery(view.state);
    if (!query.search || !query.valid) {
      count.textContent = '';
      return;
    }
    const head = view.state.selection.main;
    let total = 0;
    let current = 0;
    const cursor = query.getCursor(view.state);
    for (let r = cursor.next(); !r.done && total < MAX_COUNT; r = cursor.next()) {
      total++;
      if (r.value.from === head.from && r.value.to === head.to) current = total;
    }
    count.textContent = total === 0 ? labels.none : labels.count(current, total);
  }

  findInput.addEventListener('input', commit);
  replaceInput.addEventListener('input', commit);
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.shiftKey ? findPrevious : findNext)(view);
    }
  });
  replaceInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      replaceNext(view);
    }
  });

  return {
    dom,
    top: true,
    mount() {
      findInput.focus();
      findInput.select();
      updateCount();
    },
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.selectionSet ||
        u.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))
      ) {
        updateCount();
      }
    },
  };
}
