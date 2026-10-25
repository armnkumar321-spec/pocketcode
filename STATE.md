# PocketCode: STATE

_Last updated: 2026-10-26 (end of session 1, WIP checkpoint)_

## Current stage

**Stage 3: Backend + secure execution (in progress).** Execution runs on a dev-only Docker sandbox locally; Judge0 sign-off waits for a Linux VM (ADR 0002).

Previous:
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

### Stage 3 (in progress): what exists so far

- [x] ADR 0002: Judge0 can't run on this Mac (aarch64, cgroup v2). Execution uses a dev-only Docker sandbox provider locally; Judge0 sign-off happens on a Linux VM later. You chose this on 2026-10-26.
- [x] `infra/docker/compose.yml`: Postgres 16 (127.0.0.1:54320) and Redis 7 (127.0.0.1:63790). Both containers are running, with volumes `pgdata` and `redisdata`.
- [x] `packages/shared`:
  - `api/*`: full-Zod request/response schemas for auth, users, projects/files and runs, plus the error shape. Exported as `@pocketcode/shared/api`.
  - `jobs.ts`: queue names and the RunJob/RunResultJob types.
  - `RUN_LIMITS`, `RUN_QUOTAS`, `RUN_POLL_MS`, and the Judge0 ids and time multipliers in the language registry.
- [x] `apps/api` deps installed. `pnpm-workspace.yaml` `allowBuilds` covers esbuild and msgpackr-extract.
- [x] DB: `src/db/schema.ts` covers users, sessions, auth_tokens, user_preferences, projects, files, languages, executions and audit_events. Migrations `drizzle/0000_extensions.sql` (citext) and `0001_init.sql` are **applied to the local DB**.
- [x] Platform:
  - `config.ts`: Zod env, and refuses an unsafe production config.
  - `crypto.ts`, `errors.ts`: one error shape, mapping Zod validation and 429/413/415.
  - `csrf.ts`: Origin check on mutations.
  - `session.ts`: hashed-token sessions, sliding 30 days, httpOnly + SameSite=Lax cookie.
  - `mailer.ts`: MemoryMailer for dev/test, ResendMailer.
  - `audit.ts`, `redis.ts`, `db/client.ts`, `db/migrate.ts`.
- [x] Modules (written, **not yet wired or tested**):
  - `auth`: signup without enumeration, login with per-account throttle, logout, verify-email, forgot/reset (reset revokes all sessions), Argon2id, optional HIBP check.
  - `users`: /me, /me/preferences.
  - `projects`: projects + files CRUD, scoped by user_id, 404 for foreign rows, `baseVersion` compare-and-set returning 409 VERSION_CONFLICT, recursive soft delete.
  - `execution`: /languages, POST /runs (guest via `X-Device-Id`, daily/hourly quotas, 1 concurrent run lock, BullMQ enqueue), GET /runs/:id with poll backoff, `resultsWorker.ts` (applies started/completed results, releases the lock, sweeps stale runs, 7-day purge).
- **Not written yet:** `src/app.ts`, `src/main.ts`, `apps/exec-adapter` (worker plus Docker and Judge0 providers), `infra/judge0/`, API tests, web integration, golden and abuse suites.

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
- **Stage 3:** the API module layout is `routes.ts` (Zod type provider) + `service.ts`/`repo.ts`.
- **Runs:** source travels only in the job payload (Redis), never stored with the run.
- **Results:** the exec-adapter has queue access only. Results come back over the `run-results` queue to a results worker in the API process (Blueprint §5/§19).
- **Signup:** returns 202 for new and existing emails alike. The client then calls login.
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

- Stage 3, step "API skeleton + modules": the modules are written, and `app.ts`/`main.ts` are next. Lint, typecheck and unit tests are all green at this checkpoint (10 shared + 41 web; the API has no tests yet, so it runs with `--passWithNoTests`).

## Next 5 steps

1. **`apps/api/src/app.ts`** `buildApp(deps)`:
   - Fastify with the Zod validator/serializer compilers, and `removeContentTypeParser('text/plain')` so only JSON is accepted.
   - Plugins: `@fastify/cookie`, `@fastify/helmet`, `@fastify/rate-limit` (Redis store, `global: false`, plus per-route config).
   - `registerErrorHandling`, `registerCsrfGuard(config.APP_ORIGINS)`, `registerSessions`.
   - `@fastify/swagger` with `jsonSchemaTransform`, and swagger-ui at `/api/v1/docs` outside production.
   - Register auth/users/projects/execution routes under the `/api/v1` prefix, plus `GET /health` and `/ready` (DB + Redis ping).
   - **`src/main.ts`:** loadConfig, createDb/createRedis, run `syncLanguages`, the BullMQ `Queue<RunJob>(QUEUES.runs, { connection, prefix })`, `startResultsWorker` and a 60 s `sweepRuns` interval, then listen. Add `src/scripts/openapi.ts` to dump `docs/openapi.json`.
2. **API tests:** Vitest with Testcontainers (Postgres + Redis) in globalSetup, running migrations. Cover:
   - the auth flows, with tokens read from the MemoryMailer
   - CSRF rejections (missing or foreign Origin, non-JSON bodies)
   - rate limits
   - **IDOR tests for every owner-scoped endpoint** (a second user gets 404)
   - version conflict, quotas and the concurrent-run lock
3. **`apps/exec-adapter`:**
   - The `ExecutionProvider` interface `{ name, run(req), health() }`.
   - `DockerSandboxProvider`: compile in one container, run in a fresh one with `--network none`, `--read-only`, tmpfs, `--memory=--memory-swap 256m`, `--pids-limit 64`, `--cpus 1`, `--cap-drop ALL`, `no-new-privileges` and `--user 65534`. Inside: `ulimit -t`, a wall kill via `docker kill`, a 1 MB output kill, and a `__PC_EXIT__ code peak oom_kill` stderr marker. Images: gcc:14, eclipse-temurin:21-jdk, python:3.12-slim, node:24-slim. Refuse it in production.
   - `Judge0Provider` plus a fake-Judge0 contract test, and the BullMQ worker (posts `started`/`completed` to `run-results`; `internal_error` on the final failed attempt).
   - `infra/judge0/` compose, a hardened conf and VM steps.
4. **Web:**
   - A `/api` proxy in Vite, TanStack Query and an API client.
   - Auth screens (login, signup, verify, forgot, reset) as lazy routes, plus an Account section in Settings.
   - Replace `mockRun` in `runCurrent` with POST /runs + polling (guest `X-Device-Id` from Dexie meta).
   - Tappable compile errors (`file:line[:col]` and Python `line N`) that jump to the line.
5. **Golden + abuse suites** per language through the Docker provider: hello, stdin echo, CE, RE, TLE, MLE, output limit, fork bomb, infinite output, memory bomb, sleep forever, network attempt, FS write outside the sandbox. Add a p50/p95 timing script (target p95 < 8 s). Then the full gate, STATE/HANDOFF updates and a commit.
