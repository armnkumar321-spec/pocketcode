# PocketCode: STATE

_Last updated: 2026-10-26 (session 1)_

## Current stage

**Stage 2: Local-first MVP. Done in emulation.** All Stage 2 features are built, and the e2e gate passes on all four profiles. The "Needs real-device check" list below is still open.
Stage 1 is done (you reported the phone check as OK on 2026-10-25).

## Done

### Stage 1 (prototype)

- Monorepo, strict TS, ESLint/Prettier, CI. CodeMirror 6 with lazy languages. SymbolToolbar above the keyboard (`pointerdown` preventDefault, fires on `pointerup`). `visualViewport` shell. Autosave plus crash journal (ADR 0001). Mock Run console.

### Stage 2 (local-first MVP)

- [x] **Dexie v2 schema:** projects, files and folders (`parentId`, `kind`), tabs, drafts, prefs, meta. Sync fields (`localVersion`, `serverVersion`, `dirty`, `deletedAt`) are written now for Stage 4. Ids are UUID v7.
- [x] **v1→v2 migration:** Stage 1 scratch files move into a "Scratch" project, keeping their ids, tabs, last opened file and the wrap pref. Verified on real Stage 1 data in the browser and in a unit test.
- [x] **Repositories:** projects, files, tabs, prefs, meta and drafts.
  - Files enforce the 256 KB cap and name rules (shared `validateFileName`), and keep names unique per folder, case-insensitive.
  - Delete is a soft delete with undo. Restoring into a taken name gets a `name (1)` suffix.
  - Tombstones are purged after 30 days.
- [x] **Shared `prefsSchema`:** zod/mini, with per-field fallback.
- [x] **Responsive shell:** React Router 8 with a bottom nav (< 600 px, hidden in the editor and while the keyboard is open) and a rail (≥ 600 px).
  - Editor at 900 px and up: persistent, collapsible file tree pane.
  - Console docks bottom at 900–1279 px, right at 1280 px and up, and right in landscape at 640 px and up. Otherwise it's a bottom sheet.
- [x] **Design tokens:** CSS variables, light and dark themes via `html[data-theme]` (System/Light/Dark setting), first-paint theme boot script. Light muted text raised to AA contrast.
- [x] **i18n scaffold:** `en` plus `hi`. The Hindi dictionary is typed to the English keys, and a test checks placeholders match. `<html lang>` follows the setting.
- [x] **Screens:**
  - Home: continue card, recent files, new project, iOS install nudge, storage warning at 80% of quota.
  - Projects: list, create, rename, delete with undo snackbar, long-press menu.
  - Problems: placeholder.
  - Settings: font size slider with live preview, line height, theme, tab size, word wrap, toolbar keys, app language, storage and persistence, install, version.
- [x] **Editor:**
  - One EditorView, a per-tab `EditorState` cache (undo history survives tab switches), cursor and scroll persisted.
  - Tabs strip, and a files drawer or pane: tree with indent guides, folders, create/rename/delete with undo, long-press menu.
  - Touch-sized find/replace panel with match count.
  - Folding: fold gutter on desktop, fold all / unfold all in the ⋯ menu.
  - Wrapped lines get a hanging indent marker.
  - ⋯ menu: Find & replace, Select all/line, Copy, Paste, Fold, Word wrap, Download file.
  - SaveIndicator: Saving… / Saved on device / errors / Offline.
- [x] **Run (still a mock):** "Needs connection" when offline (never queued). Files without a language extension report that they can't run.
- [x] **PWA:**
  - vite-plugin-pwa `prompt` mode with an update banner that flushes the editor before reloading, plus an "offline ready" toast and an hourly update check.
  - Offline shell is precached.
  - Install button (`beforeinstallprompt`), plus iOS instructions.
  - `navigator.storage.persist()` runs on standalone boot, after install, and from a Settings button.
- [x] **Budget guard:** `pnpm build` fails if the shell JS is over 200 KB gz (it's 187 KiB, about 194 kB).

## Verified results (this machine, emulation only)

- Unit: 10 shared + 41 web tests pass (repos, migration, tree, journal, autosave, toolbar keys, i18n, prefs schema, visualViewport, mockRun).
- E2E: 13 tests × 4 profiles (iPhone SE 320 px WebKit, Pixel 7 Chromium, iPad gen 7 WebKit, desktop Chrome 1280). They cover:
  - the full offline editing flow (files, tabs with undo, rename, delete/undo, reload)
  - offline via the service worker
  - axe (WCAG 2.0/2.1/2.2 A+AA) on every screen and the console
  - no horizontal overflow at 320 px on every screen
  - settings applying instantly
  - a 300-line file
  - reload, immediate-reload and tab-close recovery
  - find/replace
  - mock run
- E2E result of the last full run: **52/52 passed in 1.4 min** (2 workers, 2026-10-26).
- Browser pane (in-app): migration of real Stage 1 data, the editor, the drawer, creating a file, undo across tabs, the desktop three-pane layout, and Hindi were all checked by hand.

## Decisions taken (Blueprint defaults unless noted)

- **TypeScript 6.0.3**, not 7.x: typescript-eslint 8.72 supports `<6.1`.
- **Node:** CI uses 22. This machine has Node 26.3.
- **Native selection, no `drawSelection()`** (Blueprint §11).
- **All sheets are modal** (Vaul 1.1.2's `modal={false}` is broken with controlled `open`). The console docks as a panel on wide and landscape screens instead.
- **Crash journal (ADR 0001).**
- **i18n is a small typed dictionary, not i18next.** The Blueprint is silent; this costs about 0 KB against the 200 KB shell budget. Toolbar key aria-labels are still English-only.
- **`zod/mini` in shared schemas.** It's still Zod (a locked decision), about 20 KB gz lighter in the shell.
- **iOS focus zoom:** `maximum-scale=1` is added only on iOS and only when the editor font is under 16 px. The default stays axe-clean.
- **The URL is the home of the current project and file** (`/projects/:id/files/:fileId`). Tabs are persisted in Dexie. Prefs live only in Dexie, plus a theme first-paint cache in localStorage.
- **Menus** are Radix dropdowns (keyboard and desktop friendly) with 44 px rows. Item actions run after the menu closes, so focus moves work.
- **Swipe-to-delete is not built.** Delete goes through the ⋯ or long-press menu with an undo snackbar.
- **TanStack Query is not used yet:** there is no server state until Stage 3.
- **Local e2e runs use 2 workers.** With 4 workers, runs timed out under heavy machine load (a crash-looping Homebrew `mysqld`, Zoom and the desktop app). CI uses defaults.

## Known bugs / limitations

- Under **Android-UA emulation**, Enter followed instantly by synthetic keys can drop the newline. e2e waits for the new line. Needs a check with real Gboard.
- The maskable icon is the rounded-corner PNG. A proper full-bleed maskable icon is still needed.
- The welcome carousel (Blueprint §11, "3 swipeable cards") and keyboard-shortcut hints on desktop are not built.
- Two browser tabs editing the same file on one device: the last save wins, with no warning (cross-device conflicts are Stage 4).
- Clipboard menu items need a secure context (they show "Clipboard is not available here" on plain-http LAN dev).

## Needs real-device check

1. **iOS Safari:** the toolbar sits flush above the keyboard, including after scrolling and in landscape.
2. **iOS Safari:** toolbar taps keep the keyboard open, and a swipe-scroll of the toolbar inserts nothing.
3. **Android Chrome:** `interactive-widget=resizes-content`, and the toolbar sits above the keyboard.
4. **Android Chrome / Samsung Internet:** toolbar taps keep the keyboard open.
5. **Gboard / Samsung keyboard:** no autocorrect, and no dropped newline when typing fast after Enter.
6. **iOS:** no focus zoom at 16 px, and none with the font set to 12–15 px (the `maximum-scale` path). Pinch-zoom still works. Native selection handles work.
7. **300-line file on a mid-range Android:** keystroke-to-paint under 50 ms.
8. **Tab kill from the app switcher** right after typing: text restored.
9. **Run sheet drag** between 40% and 90%, and the Input textarea with the keyboard open.
10. **Hindi IME** in the editor, and Hindi UI text rendering (Devanagari fonts).
11. **PWA:** Android install prompt and iOS Add to Home Screen. After installing, Settings shows "protected from automatic clean-up".
12. **New in Stage 2:**
    - The files drawer swipe-to-close.
    - Long-press menus on project rows and tree items (iOS doesn't fire `contextmenu`, so this uses the custom long-press path).
    - The bottom nav hides while the keyboard is open.
    - The find panel input with the keyboard open.
13. **Landscape phone:** the rail, plus the console docked on the right.

## In progress

- Nothing. Stage 2 is committed.

## Next 5 steps

1. Real-device pass on the Stage 2 items (list item 12 and up), using `adb reverse` for Android and a tunnel for iOS.
2. Stage 3: Fastify skeleton in `apps/api` (platform module: config, errors, health/ready, rate limit), Drizzle schema plus migrations, local Docker Compose (Postgres 16, Redis, Judge0).
3. Stage 3: auth module (signup, login, verify, reset, sessions with Argon2id, CSRF via SameSite=Lax + JSON-only + Origin check), OpenAPI from Zod, IDOR tests.
4. Stage 3: execution module (`/runs`, BullMQ, `ExecutionProvider` + Judge0 adapter, limits and quotas, polling with backoff), then replace `mockRun` with a TanStack Query client.
5. Stage 3: golden suite per language plus abuse tests; RunConsole compile errors tappable (jump to line).
