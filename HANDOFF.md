# PocketCode: HANDOFF

## Run and test

```bash
pnpm install                       # Node >= 22, pnpm 12 (packageManager pinned in package.json)
pnpm dev                           # web dev server, http://localhost:5173 (and LAN via --host)
pnpm lint && pnpm format:check     # ESLint + Prettier
pnpm typecheck                     # tsc in every workspace package
pnpm test                          # Vitest (shared + web)
pnpm build                         # production build (apps/web/dist, includes sw.js)
pnpm e2e                           # Playwright, Pixel 7 + iPhone SE profiles (starts its own server on :4173)
```

First-time e2e setup: `pnpm --filter @pocketcode/web exec playwright install chromium webkit`.

**On a real phone:** run `pnpm dev`, then open `http://<your-mac-LAN-IP>:5173` on a phone on the
same Wi-Fi. A service worker and install need HTTPS: use `pnpm --filter @pocketcode/web build && pnpm --filter @pocketcode/web preview`
behind a tunnel (e.g. `cloudflared tunnel --url http://localhost:4173`).

Icons: `node apps/web/scripts/gen-icons.mjs` regenerates the PNGs from `public/icon.svg`.

## Environment variables

None yet (Stage 1 is client-only). Backend env vars arrive in Stage 3. Add them to `.env.example`, and never commit `.env`.

## File map

| Path                                               | What                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| `PocketCode-Master-Prompt.md`                      | Build rules and stages (read first)                                              |
| `docs/PocketCode_Architecture_Blueprint.pdf`       | Source of truth                                                                  |
| `docs/adr/`                                        | Deviations and notable decisions                                                 |
| `packages/shared/src/languages.ts`                 | Language registry (ids, ext, editor mode, templates)                             |
| `packages/shared/src/limits.ts`                    | File cap, source/stdin limits, autosave debounce                                 |
| `apps/web/src/main.tsx`                            | Entry: visualViewport tracker + React root                                       |
| `apps/web/src/app/App.tsx`                         | Shell: top bar, lazy editor workspace, run console, boot/recovery                |
| `apps/web/src/app/uiStore.ts`                      | Zustand UI state (save status, console sheet, stdin, run)                        |
| `apps/web/src/lib/visualViewport.ts`               | Keyboard-aware `--vv-height` / `--vv-offset-top` / `data-keyboard`               |
| `apps/web/src/features/editor/EditorWorkspace.tsx` | Lazy chunk: EditorHost + SymbolToolbar                                           |
| `apps/web/src/features/editor/EditorHost.tsx`      | One EditorView, swaps EditorState per file                                       |
| `apps/web/src/features/editor/cm-extensions/`      | `setup.ts` (extensions, compartments), `theme.ts`, `languages.ts` (lazy loaders) |
| `apps/web/src/features/editor/SymbolToolbar.tsx`   | Focus-preserving key row                                                         |
| `apps/web/src/features/editor/toolbarKeys.ts`      | Key definitions + insert commands                                                |
| `apps/web/src/features/editor/autosave.ts`         | Debounced serialised saver, `flushOnHide`                                        |
| `apps/web/src/features/editor/editorSession.ts`    | Live view + file + autosaver + journal-on-hide                                   |
| `apps/web/src/features/console/`                   | `RunConsole.tsx` (Vaul sheet), `mockRun.ts` (Stage 1 stand-in for `/runs`)       |
| `apps/web/src/data/`                               | `db.ts` (Dexie schema v1), `filesRepo.ts`, `metaRepo.ts`, `journal.ts`           |
| `apps/web/tests/e2e/editor.spec.ts`                | Playwright e2e                                                                   |
| `apps/api`, `apps/exec-adapter`                    | Placeholders for Stage 3                                                         |
| `.github/workflows/ci.yml`                         | CI                                                                               |

## Gotchas

- **CodeMirror stays out of the shell bundle.** Don't import `@codemirror/*` from `app/` or `lib/`. Import it only under `features/editor/` (loaded via `lazy(() => import('EditorWorkspace'))`).
- **Editor font must stay ≥16 px**, or iOS Safari zooms the page on focus. Stage 2's font-size setting needs a different approach for smaller sizes (e.g. a `maximum-scale=1` trade-off, recorded as an ADR).
- **Vaul `modal={false}` is broken** with controlled `open` (focus trap + body pointer-events). Keep the sheet modal, or replace it with an ADR.
- **Playwright `ControlOrMeta`** follows the host OS, while CodeMirror follows the emulated UA. Use the `docEnd()` helper, which presses both. Press Enter as its own step (`typeOnNewLine`).
- Persisted data lives in IndexedDB `pocketcode` (tables `files`, `meta`), plus `localStorage` keys `pocketcode:journal:*` only between a hide and the next boot.
- The repo used to be untracked inside a git repo at `/Users/amankumar`. `pocket1/` now has its own `.git`. Run git commands from inside `pocket1/`.
- `registerType: 'prompt'`: a new service worker waits. The update-prompt UI is a Stage 2 task, so for now a hard reload (or closing all tabs) picks up a new build.
