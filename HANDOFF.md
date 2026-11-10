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

Full stack locally (Stage 3). Docker Desktop must be running:

```bash
docker compose -f infra/docker/compose.yml up -d        # Postgres :54320, Redis :63790
pnpm --filter @pocketcode/exec-adapter images:pull      # first time: gcc, temurin, python, node images (~3.4 GB)
pnpm --filter @pocketcode/api dev                       # API on :3000 (applies migrations in dev, prints dev mail links)
pnpm --filter @pocketcode/exec-adapter dev              # worker, EXECUTION_PROVIDER=docker by default
pnpm dev                                                # web on :5173, proxies /api → :3000
```

Other backend commands:

```bash
pnpm --filter @pocketcode/api db:generate               # after editing src/db/schema.ts → new SQL in apps/api/drizzle/
pnpm --filter @pocketcode/api db:migrate                # apply migrations
pnpm --filter @pocketcode/api openapi                   # regenerate docs/openapi.json
pnpm --filter @pocketcode/api test                      # integration tests (Testcontainers: needs Docker)
pnpm --filter @pocketcode/exec-adapter test:golden      # golden + abuse suites (needs the images)
pnpm --filter @pocketcode/api exec tsx src/scripts/runTimings.ts http://127.0.0.1:3000 4 5   # all languages + p95
FULLSTACK=1 pnpm --filter @pocketcode/web exec playwright test fullstack                      # real web→API→sandbox e2e (incl. Stage 4 solve gate)
python3 -I content/problems/_build/build.py                     # (re)generate problem tests (git-ignored, ~67 MB)
pnpm --filter @pocketcode/api problems:import                   # load content/problems into the DB (skips unchanged)
pnpm --filter @pocketcode/api backup:drill                      # dump → fresh postgres:16 → compare every table (docs/runbooks/backup-restore.md)
docker build -f apps/api/Dockerfile -t pocketcode-api:local .            # production API image (also exec-adapter/Dockerfile)
infra/deploy/smoke.sh <app-url> [api-origin-url]                        # post-deploy checks (CSP, HSTS, API, origin refusal)
docker run --rm -v "$PWD/infra/load:/load:ro" grafana/k6:1.2.0 run /load/runs.js   # load test (infra/load/README.md; API needs TRUST_PROXY=true)
```

OpenAPI explorer: http://127.0.0.1:3000/api/v1/docs (dev only).

First-time e2e setup: `pnpm --filter @pocketcode/web exec playwright install chromium webkit`.

**On a real phone (Wi-Fi):** run `pnpm dev`, then open `http://<your-mac-LAN-IP>:5173`. Start the API with that origin allowed: `APP_ORIGINS=http://localhost:5173,http://<LAN-IP>:5173 PUBLIC_APP_URL=http://<LAN-IP>:5173 pnpm --filter @pocketcode/api dev` (otherwise mutations get CSRF_REJECTED). Plain-http LAN pages are **not secure contexts**: no `crypto.randomUUID`, clipboard, service worker or install.
**Android over USB:** enable USB debugging, then `~/Library/Android/sdk/platform-tools/adb reverse tcp:5173 tcp:5173`
and open `http://localhost:5173` on the phone. `localhost` is a secure context, so the service worker
and install work too, and `chrome://inspect` on the Mac shows the phone's page.
**HTTPS for iOS install tests:** `pnpm --filter @pocketcode/web build && pnpm --filter @pocketcode/web preview`,
then `cloudflared tunnel --url http://localhost:4173`.

Icons: `node apps/web/scripts/gen-icons.mjs` regenerates the PNGs from `public/icon.svg`.

## Environment variables

Backend (`apps/api`): all are optional in dev and validated in `src/platform/config.ts`, which also refuses unsafe production values. Copy `apps/api/.env.example` to `.env`, and never commit `.env`.

| Var                                | Default (dev)                                                 | Notes                                                                                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                     | `postgres://pocketcode:pocketcode@127.0.0.1:54320/pocketcode` | compose Postgres                                                                                                                                                                                                              |
| `REDIS_URL`                        | `redis://127.0.0.1:63790`                                     | compose Redis                                                                                                                                                                                                                 |
| `APP_ORIGINS`                      | `http://localhost:5173,http://localhost:4173`                 | CSRF Origin allow-list                                                                                                                                                                                                        |
| `PUBLIC_APP_URL`                   | `http://localhost:5173`                                       | links in emails                                                                                                                                                                                                               |
| `COOKIE_SECURE`                    | `false` (true in production)                                  |                                                                                                                                                                                                                               |
| `SESSION_TTL_DAYS`                 | `30`                                                          | sliding                                                                                                                                                                                                                       |
| `IP_HASH_SALT`                     | dev salt                                                      | **required** in production                                                                                                                                                                                                    |
| `RESEND_API_KEY`, `MAIL_FROM`      | unset → in-memory mailer that prints links                    | required in production                                                                                                                                                                                                        |
| `HIBP_ENABLED`                     | `false`                                                       | breached-password check                                                                                                                                                                                                       |
| `QUEUE_PREFIX`                     | `pc`                                                          | BullMQ key prefix                                                                                                                                                                                                             |
| `RESULTS_WORKER`                   | `true`                                                        | run the results worker in the API process                                                                                                                                                                                     |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | unset                                                         | error reporting off when unset (`platform/errorReporter.ts`); `RELEASE` comes from the image                                                                                                                                  |
| `EDGE_PROXY_SECRET`                | unset                                                         | **required in production** (32+ chars). Shared with the Pages `/api` Function; without it `/api` answers 403 (ADR 0003)                                                                                                       |
| `TRUST_PROXY`                      | `false`                                                       | proxy addresses/CIDRs allowed to set the client IP (X-Forwarded-For). Cloudflare Tunnel on the API host: `127.0.0.1`. `true` only for tests/load tests, refused in production. Hop counts are rejected (Fastify ignores them) |

Exec-adapter (`apps/exec-adapter`, validated in `src/main.ts`):

| Var                               | Default (dev)             | Notes                                                               |
| --------------------------------- | ------------------------- | ------------------------------------------------------------------- |
| `EXECUTION_PROVIDER`              | `docker`                  | `docker` (dev only, refuses production) or `judge0` (VM) — ADR 0002 |
| `REDIS_URL`                       | `redis://127.0.0.1:63790` | queue credentials only; never the database                          |
| `QUEUE_PREFIX`                    | `pc`                      | must match the API                                                  |
| `CONCURRENCY`                     | `2`                       | Judge0: vCPU − 1                                                    |
| `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN` | unset                     | required with `judge0`                                              |

Web: `API_URL` (default `http://127.0.0.1:3000`) is where the Vite dev/preview proxy sends `/api`. Build-time: `VITE_SENTRY_DSN` (off when unset; adds its ingest origin to the CSP), `VITE_RELEASE`. The e2e build sets a fake DSN (`tests/e2e/sentryDsn.ts`).

## File map

| Path                                                                                    | What                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PocketCode-Master-Prompt.md`                                                           | Build rules and stages (read first)                                                                                                                                                       |
| `docs/PocketCode_Architecture_Blueprint.pdf`                                            | Source of truth                                                                                                                                                                           |
| `docs/adr/`                                                                             | Deviations and notable decisions                                                                                                                                                          |
| `packages/shared/src/`                                                                  | `languages.ts` (registry + Judge0 ids), `limits.ts` (file/run limits, quotas), `files.ts`, `prefs.ts` + `forms.ts` (zod/mini), `jobs.ts` (queue contract), `api/` (full-Zod API contract) |
| `apps/web/src/main.tsx`                                                                 | Entry: viewport tracker, install-prompt capture, `boot()`, router                                                                                                                         |
| `apps/web/src/app/boot.ts`                                                              | DB open/migrate, journal recovery, tombstone purge, prefs, theme                                                                                                                          |
| `apps/web/src/app/router.tsx`                                                           | Routes; the editor route is lazy (keeps CodeMirror out of the shell)                                                                                                                      |
| `apps/web/src/app/RootLayout.tsx`, `Nav.tsx`                                            | Shell per breakpoint: bottom nav (< 600 px) / rail (≥ 600 px), snackbar, update prompt                                                                                                    |
| `apps/web/src/app/PrefsProvider.tsx`, `prefs.ts`                                        | Live prefs from Dexie; `usePrefs()`, `useT()`                                                                                                                                             |
| `apps/web/src/app/uiStore.ts`                                                           | Zustand UI state (save status, console, drawer/pane, toasts)                                                                                                                              |
| `apps/web/src/data/`                                                                    | `db.ts` (Dexie v2 + v1→v2 migration), `*Repo.ts`, `tree.ts`, `journal.ts`, `live.ts` (useLiveQuery)                                                                                       |
| `apps/web/src/i18n/`                                                                    | `en.ts` (keys), `hi.ts` (typed to the same keys), `translate`, `relativeTime`                                                                                                             |
| `apps/web/src/lib/`                                                                     | `media.ts` (breakpoints), `visualViewport.ts`, `theme.ts`, `storage.ts`, `iosViewport.ts`, `flushRegistry.ts`                                                                             |
| `apps/web/src/ui/`                                                                      | Button, IconButton, Menu (Radix), FormSheet (Vaul), Snackbar, SaveIndicator, icons, `styles.ts`                                                                                           |
| `apps/web/src/features/editor/EditorScreen.tsx`                                         | Editor route: top bar, tabs, files drawer/pane, console, menu                                                                                                                             |
| `apps/web/src/features/editor/editorSession.ts`                                         | One EditorView, per-tab EditorState cache (LRU 8), autosave, journal-on-hide                                                                                                              |
| `apps/web/src/features/editor/cm-extensions/`                                           | `setup.ts` (compartments for prefs), `searchPanel.ts`, `wrapIndent.ts`, `theme.ts`, `languages.ts`                                                                                        |
| `apps/web/src/features/editor/FilesPanel.tsx`, `FileTabs.tsx`                           | Explorer tree (create/rename/delete with undo), tab strip                                                                                                                                 |
| `apps/web/src/features/editor/toolbarKeyMeta.ts`, `toolbarKeys.ts`, `SymbolToolbar.tsx` | Key ids/labels (no CM), key commands, key row                                                                                                                                             |
| `apps/web/src/features/console/`                                                        | `ConsoleBody` (tappable errors), `ConsoleSheet` (phone), `ConsolePanel` (docked), `runCurrent` (POST /runs), `useRunView` (TanStack Query polling)                                        |
| `apps/web/src/features/auth/`                                                           | `AuthScreens` (lazy: sign in/up, verify, forgot, reset), `AccountSection`, `AccountDataSection` (export, delete account), `session.ts` (useMe, safeNext)                                  |
| `apps/web/src/features/legal/`                                                          | `privacy.md`, `terms.md` (drafts: fill operator and grievance officer before launch), `LegalScreen` (/privacy, /terms)                                                                    |
| `apps/web/src/data/api.ts`, `queryClient.ts`                                            | The only server access (typed, ApiError); query client (lazy chunks only)                                                                                                                 |
| `apps/web/src/lib/errorLocations.ts`                                                    | Parses gcc/javac/node/python error locations into tappable parts                                                                                                                          |
| `apps/web/src/features/{home,projects,settings,pwa}/`                                   | Screens; PWA update prompt and install prompt                                                                                                                                             |
| `apps/web/src/features/problems/`                                                       | `ProblemsListScreen`, `ProblemScreen` (Statement/Code/Submissions), `VerdictSheet`, `Markdown` + `texLite`, `routes.tsx` (QueryClientProvider wrappers)                                   |
| `apps/web/src/data/docStore.ts`, `draftsRepo.ts`                                        | `DocStore` interface shared by project files and problem drafts (`draft:<slug>:<lang>`)                                                                                                   |
| `apps/web/src/features/editor/useEditorSetup.ts`, `EditorActionsMenu.tsx`               | Editor prefs/flush wiring and the ⋯ menu, shared by the project editor and the problem Code tab                                                                                           |
| `content/problems/`                                                                     | Problem packages (`meta.yaml`, `statement.md`, `tests/`); `_build/build.py` generates them                                                                                                |
| `apps/api/src/modules/sync/`, `apps/web/src/data/sync/`                                 | Sync API (push/pull, `sync_seq` trigger in migration 0003); web engine, conflicts, lazy controller (`lib/syncControl.ts`)                                                                 |
| `apps/api/src/modules/problems/`                                                        | `routes.ts`, `importer.ts`, `judging.ts` (limits, enqueue + lock + quota, apply outcome)                                                                                                  |
| `apps/exec-adapter/src/judge.ts`                                                        | Submission judging: `runBatch` + shared checkers → verdict                                                                                                                                |
| `apps/web/scripts/check-bundle.mjs`                                                     | Shell JS budget (Blueprint §2)                                                                                                                                                            |
| `apps/web/tests/e2e/`                                                                   | `helpers.ts` (incl. `mockRuns`), `editor`, `projects`, `shell` (axe, overflow, settings, offline), `fullstack` (FULLSTACK=1)                                                              |
| `apps/api/src/app.ts`, `main.ts`, `runtime.ts`                                          | `buildApp(deps)` (plugins, CSRF, sessions, OpenAPI, routes); process entry; real deps                                                                                                     |
| `apps/api/src/platform/`                                                                | config, crypto, errors (one shape), csrf, session, mailer, audit, redis                                                                                                                   |
| `apps/api/src/db/` + `apps/api/drizzle/`                                                | Drizzle schema, client, migrator; SQL migrations                                                                                                                                          |
| `apps/api/src/modules/{auth,users,projects,execution}/`                                 | routes + service/repo; `execution/resultsWorker.ts`, `quota.ts`, `languages.ts`                                                                                                           |
| `apps/api/test/`                                                                        | Testcontainers globalSetup, `helpers.ts` (Client with cookie jar), auth/projects(IDOR)/execution/openapi tests                                                                            |
| `apps/api/src/scripts/`                                                                 | `openapi.ts`, `runTimings.ts` (all languages + p95)                                                                                                                                       |
| `apps/exec-adapter/src/`                                                                | `provider.ts` (interface), `docker/` (sandbox provider, languages, proc), `judge0/`, `worker.ts`, `main.ts`                                                                               |
| `apps/exec-adapter/test/`                                                               | golden, abuse, Judge0 contract (fake server), worker                                                                                                                                      |
| `infra/docker/compose.yml`, `infra/judge0/`                                             | Local Postgres + Redis; Judge0 VM compose, hardened conf, setup + sign-off steps                                                                                                          |
| `docs/openapi.json`                                                                     | Generated API description                                                                                                                                                                 |
| `apps/web/headers.config.ts`                                                            | Page CSP + HSTS + cache headers: emitted as `dist/_headers` (Cloudflare Pages) and applied by `vite preview` (so e2e runs under the real CSP)                                             |
| `apps/web/functions/api/[[path]].ts`, `apps/web/edge/proxy.ts`                          | Cloudflare Pages Function: same-origin `/api` proxy to the API tunnel with the edge secret and visitor IP (ADR 0003)                                                                      |
| `apps/api/src/platform/clientIp.ts`                                                     | `request.clientIp` (edge header when the secret matches, else `request.ip`); refuses `/api` without the secret                                                                            |
| `apps/api/Dockerfile`, `apps/exec-adapter/Dockerfile`, `.dockerignore`                  | Production images (build from repo root); API entrypoint `serve` / `migrate` / `problems-import`                                                                                          |
| `infra/deploy/`                                                                         | `api-vm/` and `exec-vm/` compose + env examples, `db-roles.sql`, `deploy.sh`, `smoke.sh`                                                                                                  |
| `.github/workflows/deploy.yml`, `deploy-env.yml`                                        | Images → staging → production (approval) with smoke checks                                                                                                                                |
| `packages/shared/src/telemetry.ts`                                                      | `PRIVATE_DATA_COLLECTION`, `scrubEvent`, `scrubBreadcrumb`, `redactErrorText` (Drizzle params)                                                                                            |
| `apps/web/src/lib/errorReporting.ts`, `lib/sentry.ts`                                   | Lazy Sentry for the web (never import `sentry.ts` statically)                                                                                                                             |
| `apps/api/src/platform/errorReporter.ts`, `errorRedaction.ts`                           | `deps.reporter` (Sentry or no-op); log serializer and report redaction for database errors                                                                                                |
| `apps/web/src/app/RouteAnnouncer.tsx`, `lib/focusSource.ts`                             | Page titles from the h1, navigation announcements/focus; keyboard-vs-pointer focus source                                                                                                 |
| `apps/web/tests/e2e/a11y.spec.ts`, `perf.spec.ts`                                       | WCAG 2.2 checks axe does not make (targets, keyboard, titles, dark theme, text spacing); LCP on throttled 4G (Pixel 7)                                                                    |
| `.github/workflows/uptime.yml`                                                          | Uptime check every 10 min (`UPTIME_TARGETS`)                                                                                                                                              |
| `apps/mobile/`                                                                          | Test-only Android APK (Capacitor WebView + server-address launcher); README has the phone test steps                                                                                      |
| `docs/runbooks/`                                                                        | `backup-restore.md` (monthly drill, PITR restore, drill log)                                                                                                                              |
| `apps/api/src/scripts/restoreDrill.ts`                                                  | Backup restore drill (snapshot-consistent dump, restore in a throwaway container, compare)                                                                                                |
| `infra/load/`                                                                           | k6 `runs.js` (limits under races + run burst) and README with results                                                                                                                     |

## Gotchas

- **Docker Desktop must be running** for Postgres and Redis (`open -a Docker`). Judge0 cannot run on this Mac (ADR 0002).
- **pnpm 12 blocks install scripts.** Allowed ones are listed under `allowBuilds` in `pnpm-workspace.yaml`. Add a package there only if it really needs its script.
- **Web bundle vs Zod:** the web app may import only _types_ from `@pocketcode/shared/api`. Runtime schemas it needs live in zod/mini (`prefs.ts`, `forms.ts`); importing full-Zod schemas into any web chunk hoists Zod core into the shell (+10 KB, seen in Stage 3).
- **Unique violations** come wrapped in `DrizzleQueryError`; look for code `23505` along `err.cause` (see `projects/routes.ts`).
- **CodeMirror focus before selection:** focus the view first, then dispatch the selection (`editorCommands.goTo`). Otherwise the browser restores its old DOM caret on focus and CodeMirror adopts it.
- **Rate limits in dev:** behind the Vite proxy every browser is 127.0.0.1; the full-stack e2e resets `pc:rl:*` / `q:run:*` / `lock:run:*` in the dev Redis first.
- **Docker sandbox** writes each job to a temp dir under `os.tmpdir()` (shared with Docker Desktop by default). Runs use `--user 65534`, so files are written 0644 in a 0777 dir.
- **Problem tests are not in git.** After a fresh clone, run `build.py` and then `problems:import`, or the problems list is empty and judging has no tests.
- **Hidden tests:** never add hidden `test_cases` fields to a response schema. `apps/api/test/problems.test.ts` greps every response for hidden inputs and outputs.
- **Drizzle uses `casing: 'snake_case'`** in both `drizzle.config.ts` and `db/client.ts`. Keep them in sync, or column names break.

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
- **CSP:** scripts are `'self'` only, so no inline `<script>` in `index.html` (use a file in `public/`, like `theme-boot.js`). Styles allow `'unsafe-inline'` (CodeMirror and Vaul inject `<style>`). A new external origin (Sentry ingest, fonts) must be added in `headers.config.ts`; `security.spec.ts` fails on any violation.
- **Service worker vs route mocks:** once the worker controls a page (after a reload or second navigation), it fetches `/api` itself and Playwright's `page.route` mocks do not see it. Tests that reload with mocked API use `test.use({ serviceWorkers: 'block' })` or a fresh page.
- **Production images run TypeScript through tsx** (`node --import tsx`), because `@pocketcode/shared` exports `.ts` source. Keep `tsx` in `dependencies` of api and exec-adapter.
- **Migrations must be expand-only**: they run while the previous API version still serves (runbook `deploy.md`).
- **Production API needs the edge headers.** Hitting a production-config API directly (curl, k6) gets 403 unless you send `x-pocketcode-edge`. Local web preview uses the dev API, which has no secret.
- **Never put user data in error messages or logs.** Log `{ err }` only through the Fastify logger (its serializer redacts database values); report through `deps.reporter`. Do not import `@sentry/*` elsewhere, and keep `defaultIntegrations: false` on the server: Sentry 11 defaults collect bodies, job args and local variables.
- **Stopping local servers:** `pnpm … start` runs `tsx`, whose real process is a node child. Stop both with `pkill -f "tsx/dist/cli.mjs src/main.ts"; pkill -f "pocket1/.*tsx.*src/main.ts"` and check `lsof -iTCP:3000 -sTCP:LISTEN`.
- **Accessibility rules the tests enforce:** every control ≥ 44 px (use `standaloneLink` for links outside sentences), one h1 per screen (it becomes the page title), keyboard focus always visible. Keep Vaul/Radix and other heavy UI out of the shell (lazy-load sheets; `perf.spec.ts` holds the LCP budget).
- **Test APK:** `pnpm --filter @pocketcode/mobile apk` needs Android Studio's JDK in `JAVA_HOME`; on this network Java's IPv6 times out, so set `JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true`. The APK is not the product (PocketCode ships as a PWA).
- **Personal files live in this folder** (`Aman_Kumar_*.pdf/.xlsx`). They are git-ignored; never `git add -A` without checking `git status`.
- **Git:** `pocket1/` has its own `.git`; the home folder is a separate repo. Run git commands from inside `pocket1/`.
