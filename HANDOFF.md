# PocketCode: HANDOFF

## Run and test

```bash
pnpm install                       # Node >= 22, pnpm 12 (packageManager pinned in package.json)
pnpm dev                           # web dev server, http://localhost:5173 (and LAN via --host)
pnpm lint && pnpm format:check     # ESLint + Prettier
pnpm typecheck                     # tsc in every workspace package
pnpm test                          # Vitest (shared + web)
pnpm build                         # production build + shell bundle budget check (fails > 200 KB gz)
pnpm e2e                           # Playwright: iPhone SE, Pixel 7, iPad, desktop (builds + previews on :4173)
```

First-time e2e setup: `pnpm --filter @pocketcode/web exec playwright install chromium webkit`.

**On a real phone (Wi-Fi):** run `pnpm dev`, then open `http://<your-mac-LAN-IP>:5173`.
**Android over USB:** enable USB debugging, then `~/Library/Android/sdk/platform-tools/adb reverse tcp:5173 tcp:5173`
and open `http://localhost:5173` on the phone. `localhost` is a secure context, so the service worker
and install work too, and `chrome://inspect` on the Mac shows the phone's page.
**HTTPS for iOS install tests:** `pnpm --filter @pocketcode/web build && pnpm --filter @pocketcode/web preview`,
then `cloudflared tunnel --url http://localhost:4173`.

Icons: `node apps/web/scripts/gen-icons.mjs` regenerates the PNGs from `public/icon.svg`.

## Environment variables

None yet (Stages 1–2 are client-only). Backend env vars arrive in Stage 3. Add them to `.env.example`, and never commit `.env`.

## File map

| Path                                                                                    | What                                                                                                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `PocketCode-Master-Prompt.md`                                                           | Build rules and stages (read first)                                                                           |
| `docs/PocketCode_Architecture_Blueprint.pdf`                                            | Source of truth                                                                                               |
| `docs/adr/`                                                                             | Deviations and notable decisions                                                                              |
| `packages/shared/src/`                                                                  | `languages.ts` (registry), `limits.ts`, `files.ts` (name rules), `prefs.ts` (zod/mini prefs schema)           |
| `apps/web/src/main.tsx`                                                                 | Entry: viewport tracker, install-prompt capture, `boot()`, router                                             |
| `apps/web/src/app/boot.ts`                                                              | DB open/migrate, journal recovery, tombstone purge, prefs, theme                                              |
| `apps/web/src/app/router.tsx`                                                           | Routes; the editor route is lazy (keeps CodeMirror out of the shell)                                          |
| `apps/web/src/app/RootLayout.tsx`, `Nav.tsx`                                            | Shell per breakpoint: bottom nav (< 600 px) / rail (≥ 600 px), snackbar, update prompt                        |
| `apps/web/src/app/PrefsProvider.tsx`, `prefs.ts`                                        | Live prefs from Dexie; `usePrefs()`, `useT()`                                                                 |
| `apps/web/src/app/uiStore.ts`                                                           | Zustand UI state (save status, console, drawer/pane, toasts)                                                  |
| `apps/web/src/data/`                                                                    | `db.ts` (Dexie v2 + v1→v2 migration), `*Repo.ts`, `tree.ts`, `journal.ts`, `live.ts` (useLiveQuery)           |
| `apps/web/src/i18n/`                                                                    | `en.ts` (keys), `hi.ts` (typed to the same keys), `translate`, `relativeTime`                                 |
| `apps/web/src/lib/`                                                                     | `media.ts` (breakpoints), `visualViewport.ts`, `theme.ts`, `storage.ts`, `iosViewport.ts`, `flushRegistry.ts` |
| `apps/web/src/ui/`                                                                      | Button, IconButton, Menu (Radix), FormSheet (Vaul), Snackbar, SaveIndicator, icons, `styles.ts`               |
| `apps/web/src/features/editor/EditorScreen.tsx`                                         | Editor route: top bar, tabs, files drawer/pane, console, menu                                                 |
| `apps/web/src/features/editor/editorSession.ts`                                         | One EditorView, per-tab EditorState cache (LRU 8), autosave, journal-on-hide                                  |
| `apps/web/src/features/editor/cm-extensions/`                                           | `setup.ts` (compartments for prefs), `searchPanel.ts`, `wrapIndent.ts`, `theme.ts`, `languages.ts`            |
| `apps/web/src/features/editor/FilesPanel.tsx`, `FileTabs.tsx`                           | Explorer tree (create/rename/delete with undo), tab strip                                                     |
| `apps/web/src/features/editor/toolbarKeyMeta.ts`, `toolbarKeys.ts`, `SymbolToolbar.tsx` | Key ids/labels (no CM), key commands, key row                                                                 |
| `apps/web/src/features/console/`                                                        | `ConsoleBody`, `ConsoleSheet` (phone), `ConsolePanel` (docked), `runCurrent`, `mockRun`                       |
| `apps/web/src/features/{home,projects,settings,problems,pwa}/`                          | Screens; PWA update prompt and install prompt                                                                 |
| `apps/web/scripts/check-bundle.mjs`                                                     | Shell JS budget (Blueprint §2)                                                                                |
| `apps/web/tests/e2e/`                                                                   | `helpers.ts`, `editor.spec.ts`, `projects.spec.ts`, `shell.spec.ts` (axe, overflow, settings, offline)        |
| `apps/api`, `apps/exec-adapter`                                                         | Placeholders for Stage 3                                                                                      |

## Gotchas

- **CodeMirror stays out of the shell bundle.** Import `@codemirror/*` only under `features/editor/` and `features/console/runCurrent.ts`. Shell code that needs the editor goes through `lib/flushRegistry.ts`. `pnpm build` fails above 200 KB gz (it was 187 KiB at the end of Stage 2).
- **Use `zod/mini` in `packages/shared`.** Full `zod` adds about 20 KB gz to the shell.
- **iOS focus zoom:** `maximum-scale=1` is added on iOS only, and only when the editor font is < 16 px (`syncIOSFocusZoom`). axe flags `maximum-scale` otherwise.
- **Vaul `modal={false}` is broken** with controlled `open`. All sheets are modal. Sheets need `autoFocus` on `Drawer.Root` to move focus into a form opened above another sheet.
- **Radix menus:** item actions run in `onCloseAutoFocus`, after the menu's focus trap is gone. Pass `restoreFocus={false}` when an action moves focus (editor menu).
- **Anything that must sit above sheets** (snackbar, update prompt) is portalled to `<body>`. `.app-shell` is `position: fixed`, so it is its own stacking context.
- **CM base theme uses `display: flex !important` on gutters.** Hiding a gutter needs a more specific selector (see `styles.css`).
- **Playwright:** `ControlOrMeta` follows the host OS while CodeMirror follows the emulated UA, so `docEnd()` presses both. Press Enter as its own step (`typeOnNewLine`). The snackbar's Undo must be targeted with `snackbarUndo()`, since the toolbar has an Undo too. `reuseExistingServer: false`, because a stale preview serves an old build.
- **Persisted data** lives in IndexedDB `pocketcode` (projects, files, tabs, drafts, prefs, meta). The `localStorage` keys are `pocketcode:journal:*` (between a hide and the next boot) and `pocketcode:theme` (first-paint cache only).
- **Stage 1 scratch files** keep their ids (`scratch-<lang>`) after migration, because journal entries reference file ids.
- **Git:** `pocket1/` has its own `.git`; the home folder is a separate repo. Run git commands from inside `pocket1/`.
