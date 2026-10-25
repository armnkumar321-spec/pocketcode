# PocketCode: STATE

_Last updated: 2026-10-25 (session 1)_

## Current stage

**Stage 1: Prototype (risk spike).** Everything that can be checked here is built and verified.
What's left is the **real-device confirmation** list below. Stage 1 counts as done once those are
checked on a real iPhone and Android phone.

## Done

- [x] Own git repo at `pocket1/` (it used to sit inside the home-dir repo). pnpm workspaces: `apps/web`, `apps/api`, `apps/exec-adapter`, `packages/shared`, `infra/*`, `content/problems`, `docs`.
- [x] Strict TS (`tsconfig.base.json`), ESLint flat config (typescript-eslint + react-hooks), Prettier, `.editorconfig`, GitHub Actions CI (lint, format, typecheck, unit, build, plus an e2e job).
- [x] `packages/shared`: language registry (6 languages, templates, ext mapping), limits (256 KB file cap, 64 KB source, 1 MB stdin, 500 ms autosave).
- [x] `apps/web` PWA page: Vite 8, React 19, Tailwind v4, vite-plugin-pwa (`registerType: 'prompt'`), manifest and icons.
- [x] CodeMirror 6 editor with lazy language chunks (C/C++, Java, Python, JS, TS), line numbers, bracket matching, auto-close brackets, auto-indent, undo/redo, word wrap (on by default on phones), 16 px font (no iOS focus zoom). `autocapitalize/autocorrect/spellcheck/writingsuggestions` are off.
- [x] SymbolToolbar: `Tab ( ) { } [ ] ; < > = " ' & | ! + - * / % _ :`, ← → ↑ ↓ (hold to repeat), undo and redo. Uses `pointerdown`/`mousedown` preventDefault, fires on `pointerup`, and swipe-scroll cancels it. Keys are 44×44 px.
- [x] Keyboard positioning: `lib/visualViewport.ts` mirrors `visualViewport` into `--vv-height/--vv-offset-top` and sets `data-keyboard`. The shell is fixed to the visual viewport. Viewport meta includes `interactive-widget=resizes-content`.
- [x] Autosave to IndexedDB (Dexie): 500 ms debounce, serialized writes, flush on `visibilitychange→hidden` and `pagehide`, plus a synchronous localStorage crash journal drained on boot (ADR 0001).
- [x] Reload recovery: last language, word wrap, cursor position, and one scratch file per language.
- [x] Mock Run: Vaul bottom sheet (snaps at 40% and 90%) with Input/Output/Errors tabs, an aria-live announcement, and a `MOCK_COMPILE_ERROR` marker that demos the Errors tab. Says plainly that no code is executed.
- [x] Tests: Vitest has 26 web + 3 shared tests (autosave, repos, journal, toolbar commands, visualViewport, mockRun). Playwright has 10 e2e tests × 2 profiles (Pixel 7 Chromium, iPhone SE WebKit), all green and stable over 3 repeats.

## Verified results (this machine, emulation only)

- 300-line C++ file: inserted, typed, and saved with 300 lines intact. Keystroke latency is only a loose regression guard (<100 ms/key under emulation). It is **not** a mid-range Android number.
- Text survives reload after autosave, an immediate reload inside the debounce window, and closing the tab.
- Toolbar taps keep `.cm-content` focused (Chromium + WebKit emulation, and the in-app browser).
- No horizontal overflow at 320 px. Layout checked visually at 320/360/390.
- Bundle: shell 126 KB gz JS. The editor chunk is about 86 KB gz CodeMirror core plus a 14.5 KB gz workspace; each language loads on demand (9–35 KB gz).

## Decisions taken (Blueprint defaults unless noted)

- **TypeScript 6.0.3**, not 7.x: typescript-eslint 8.72 supports `<6.1`.
- **Node:** CI uses 22 (locked). This machine has Node 26.3. Nothing Node-26-specific is used.
- **Native selection, no `drawSelection()`:** this follows Blueprint §11, "rely on native selection handles".
- **Run console is modal.** Vaul 1.1.2 never passes `modal` to Radix. With controlled `open`, `modal={false}` still traps focus and sets `body{pointer-events:none}`. Tapping above the sheet closes it. Stage 3 "tap error → jump to line" should close or lower the sheet and then move the cursor.
- **Crash journal (ADR 0001):** a localStorage write-ahead buffer. IndexedDB stays the source of truth.
- **Scratch file per language** (`scratch-<languageId>`) is a Stage 1 stand-in for projects. Stage 2 replaces it with a `version(2)` Dexie schema and a migration.
- Toolbar **Tab inserts 4 spaces** (the indent unit) and auto-closes brackets and quotes through CM `insertBracket`. Closing keys step over.
- Wrap default: on when `(max-width: 899px), (pointer: coarse)`. The user toggle is persisted.
- Save over 256 KB: refused with the status "Not saved: file over 256 KB". The text stays in the editor.

## Known bugs / limitations

- Under **Android-UA emulation**, Enter followed instantly by synthetic keys can drop the newline (CM defers Android Enter). e2e waits for the new line. Needs a check with real Gboard fast typing.
- The maskable icon is the same rounded-corner PNG. Stage 2 needs a proper full-bleed maskable icon.
- Landscape console as a right-side panel (≥640 px) is not built yet (Stage 2 responsive shell).
- No fold gutter, find/replace, or wrapped-line indent marker yet (Stage 2).

## Needs real-device check

1. **iOS Safari:** the toolbar sits flush above the keyboard (no gap, and it isn't hidden behind the QuickType bar). This includes after scrolling while typing and in landscape.
2. **iOS Safari:** tapping toolbar keys keeps the keyboard open, and a swipe-scroll of the toolbar doesn't insert anything.
3. **Android Chrome:** `interactive-widget=resizes-content` resizes the layout, and the toolbar sits above the keyboard.
4. **Android Chrome / Samsung Internet:** toolbar taps keep the keyboard open.
5. **Gboard / Samsung keyboard:** no autocorrect or auto-capitalisation in the editor, and no dropped newline when typing fast after Enter.
6. **iOS:** no auto-zoom on focus (16 px font), and native selection handles work (long-press select, drag handles).
7. **300-line file on a mid-range Android (4 GB RAM):** keystroke-to-paint <50 ms and smooth scrolling.
8. **Tab kill from the app switcher** (iOS and Android) right after typing: text restored on reopen.
9. **Run sheet drag** between 40% and 90%, and the Input textarea with the keyboard open (Vaul `repositionInputs`).
10. **Hindi IME** composition in the editor (Blueprint §18).
11. PWA install prompt on Android, and "Add to Home Screen" on iOS.

## In progress

- Nothing. Stage 1 code is committed.

## Next 5 steps

1. Run the real-device checklist above on a phone, using `pnpm dev` + LAN URL or a tunnel. Fix whatever breaks, especially items 1–4.
2. Stage 2: Dexie `version(2)` schema (projects, files/folders, tabs, drafts, prefs) plus a migration from Stage 1 scratch files. Add repositories with unit tests.
3. Stage 2: responsive shell with React Router (bottom nav, rail, panes), design tokens, light/dark theme switch, i18n scaffold (en, hi).
4. Stage 2: EditorHost per-tab `EditorState` cache, find/replace panel, files drawer, settings (font size, tab size, wrap, toolbar keys), SaveIndicator component.
5. Stage 2: PWA update prompt (`useRegisterSW`), offline shell e2e, `navigator.storage.persist()`, and add Playwright iPad and desktop projects plus axe.
