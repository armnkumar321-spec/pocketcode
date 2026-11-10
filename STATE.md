# PocketCode: STATE

_Last updated: 2026-11-09 (session 5, monitoring + accessibility/performance)_

## Current stage

**Stage 5: Hardening + launch. In progress.** Stage 4 is done on this machine (phone check pending, see "Phone check (Stage 4)").

Launch gate (Blueprint §16) and Stage 5 list:

- [ ] Egress test reviewed on the execution VM. Docker sandbox: blocked (abuse suite). Judge0 VM: needs a VM.
- [x] Abuse suite (fork bomb, infinite output, memory bomb, sleep, network, writes outside the sandbox): Docker sandbox. Judge0 VM: pending.
- [x] IDOR tests for every owner-scoped endpoint (API tests, incl. sync and /me/export).
- [x] **Rate limits and quotas under load (k6)** (session 4, local Docker sandbox). Repeat on staging + Judge0 VM.
- [x] **CSP, HSTS and cookie flags verified** (session 4) with the production config and the production page headers. Re-check on the deployed domain (`curl -I`) once deployed.
- [x] **Backup restore drill** (session 4) on the dev database. Must be run once against the managed database after deployment (runbook drill log).
- [x] **Privacy policy, terms, account deletion path live** (session 3). The policy and terms are drafts: the grievance officer and operator name must be filled in and reviewed before launch.
- [x] **Account export** (Settings → Account → Download my data).
- [x] **Server tombstone purge after 30 days** (makes the policy's retention true).
- [x] **Accessibility pass beyond axe and LCP budget** (session 5). Screen-reader pass on real phones still open (Needs real-device check 20).
- [~] **Deployment and monitoring built (sessions 4–5), not yet deployed:** Dockerfiles, compose for both VMs, least-privilege DB roles, Pages `/api` Function (ADR 0003), CI deploy (staging on merge, approval to promote), smoke checks, runbooks. Needs accounts/VMs/domain from you. Sentry (off until DSN) and an uptime workflow are in; Grafana dashboards optional.
- [ ] Optional behind flags: AI hints, Google sign-in, bookmarks.

## Test APK (session 5, 2026-11-10)

- `apps/mobile`: Capacitor 8.5.3 Android wrapper (debug-signed, `dev.pocketcode.test`) for phone testing before deploy. A launcher page remembers the server address (default: the Mac's Wi-Fi IP, port 4173), checks it is reachable, and opens it; Android Back goes back in the app. Not a Blueprint deviation: the product stays a PWA.
- Verified on the Android 16 emulator: launcher → app, C++ run with input → `42` through the Mac's sandbox, problems from the API, Back, data kept across restarts.
- Fixed my own mistake: commit 24a1900 had swept two personal files (`Aman_Kumar_*.pdf/.xlsx`) into the repo via `git add -A`. Never pushed (no remote); amended out (now 06f8790), files untouched on disk and now git-ignored.

## Stage 5 error and empty states (session 5, 2026-11-09)

- **Errors in the app's own words (en/hi):** `lib/errorMessage.ts` maps code + stable `details.reason` (new `ERROR_REASONS` in shared: concurrent, guest_hourly, guest_daily, daily, lockout, source, stdin, file) to localized text. No screen shows the server's English message any more.
- **Fixes:** problems list/page said "needs a connection" for any error (now offline vs server error, with Retry); problem error screen had no h1/title; a run that failed to start left an empty console sheet over the editor; RouteError showed raw text and hardcoded English (now: Page not found / PocketCode was updated + Reload / crash, with titles); size limits checked before sending (64 KB code, 1 MB input); submit after the session ended offers Sign in; "Clear filters" when nothing matches; RouteAnnouncer follows late or changed headings (MutationObserver).
- **Regression caught by full-stack e2e and fixed:** wrong-password sign-in showed a generic error; now "Email or password is incorrect." (mocked test added).
- **Verified:** errors.spec 36/36 (each main fix checked to fail without it), a11y 24/24, full mocked e2e 146 passed, full-stack 20/20, API 69, web unit 73, shell 157.4 KB. One iPhone SE flake seen once in problems.spec ("Use as input" → Code tab); 12/12 on repeat.

## Stage 5 accessibility and performance (session 5, 2026-11-09)

- **Audit first, then fixes, then permanent checks** (`tests/e2e/a11y.spec.ts`, 4 profiles):
  - **Touch targets ≥ 44 px** on every screen and the editor (was: snackbar ×, difficulty chips, problem tabs, Copy buttons, file tabs and their close buttons, and standalone links at 20 px). Standalone links use `standaloneLink` (`ui/styles.ts`); links inside sentences are exempt.
  - **Keyboard trap fixed (WCAG 2.1.2):** with `indentWithTab`, Tab never left the editor; Escape only simplified the selection. Escape now arms CodeMirror's tab-focus mode, so Escape then Tab leaves. The editor's description says so (`aria-describedby`, en/hi).
  - **Editor focus indicator** when focus arrives by keyboard (`lib/focusSource.ts`, outline in `styles.css`); no outline while typing after a tap.
  - **Page titles (2.4.2)** were "PocketCode" everywhere; `app/RouteAnnouncer.tsx` titles each page from its h1 and, after a navigation, either moves focus to the h1 (if focus was lost) or announces the title in a polite live region.
  - Every Tab stop shows a focus indicator and is not covered (Chromium); axe in the dark theme; no overflow at 320 px with WCAG 1.4.12 text spacing; reduced motion turns transitions off.
  - The editor and title fixes were checked to fail without the fix.
- **LCP** (`tests/e2e/perf.spec.ts`, Pixel 7, DevTools throttling with Lighthouse's mobile constants: 562.5 ms RTT, 1.47 Mbps, CPU 4×), three runs:
  - `/` first visit **2.33–2.42 s** (was 2.61–2.70), repeat **~140 ms**. Asserted < 2.5 s.
  - `/problems` repeat **~190 ms** (asserted). First visit straight to it **~3.0 s** (was 5.3 s): HTML → shell → route chunk → API is four 562 ms round trips, so it is reported, not asserted. Check with Lighthouse on staging (Cloudflare's edge RTT is far lower).
  - What changed: the problems list no longer loads the problem page's Markdown and editor (~150 KB); Vaul/Radix left the shell (Home's New project sheet loads on first tap and is prefetched 3 s after load; `/projects` is a lazy route); Sentry loads 5 s after `load`; the "works offline" toast waits for the first tap or key (it had become the LCP element).
  - **Shell 193.6 → 155.1 KB gz.**
- **Bug found and fixed:** the lazily mounted New project sheet opened with an empty name (the default came from Vaul's `onOpenChange`, which does not fire on mount). New e2e test; fails without the fix.
- **Verified:** lint, format, typecheck; shared 22, web 70; e2e 114 passed (30 skipped by design); **full-stack e2e 20/20** with the real API and sandbox; perf spec 3 runs stable.
- **Housekeeping:** the API and exec-adapter started for the 2026-11-07 load test were still running on 127.0.0.1 (my `pkill` pattern missed the node child). Stopped; HANDOFF has the right command.

## Stage 5 monitoring (session 5, 2026-11-09)

- **Sentry 11.9.0, off unless a DSN is set.** Web: `lib/errorReporting.ts` (shell, tiny) loads `lib/sentry.ts` lazily after idle (30 KB gz chunk, shell +0.3 KB only with a DSN); early errors are kept and sent once loaded; route crashes are reported, "not found" is not. The build adds the DSN's ingest origin to `connect-src`, nothing else. API: `platform/errorReporter.ts` (`deps.reporter`, no-op by default) reports 5xx (route pattern, method, request id), results-worker failures, sweeper/purge failures and boot crashes. Release = commit SHA (Docker build arg, `VITE_RELEASE`).
- **Privacy:** Sentry 11 collects request bodies, queue job args and local variables by default. All off via `PRIVATE_DATA_COLLECTION`; server uses `defaultIntegrations: false` with an explicit list; `scrubEvent` / `scrubBreadcrumb` (shared) drop user, extra, request data, queries, console breadcrumbs.
- **Execution VM has no internet**, so no Sentry there: the API reports runs ending `internal_error`, submissions judged `IE`, and runs that never got a result.
- **Privacy bug fixed (existing, logs):** Drizzle's error message contains `params: <values>` (file content, stdin, emails) and Postgres errors carry values in `detail`/`where`. These went into server logs through pino's `{ err }`. Now `serializeError` (logger) and `redactError` (reports) keep SQL, code and stack and drop the values. Test fails without it.
- **Uptime:** `.github/workflows/uptime.yml` (every 10 min, `UPTIME_TARGETS`); runbook `docs/runbooks/monitoring.md` with alerts and first checks. Privacy policy now lists Cloudflare and Sentry.
- **Verified:** shared 22, web 70, API 68, exec-adapter 63, e2e 84 (the whole suite runs with reporting on; a new test intercepts the browser envelope and checks no user, cookie, query or console output, and fails without the scrubber), real Sentry Node client against a local ingest (one event, no source/cookie/query/email/IP), API image reports a boot crash with release and environment; actionlint clean; shell 193.6 KB. API image is now 537 MB (Sentry's OpenTelemetry deps).
- **Not verified:** a real Sentry project (needs your account).

## Stage 5 deploy setup (session 4, 2026-11-07, second half)

- **ADR 0003:** `/api/*` on the app domain is a Cloudflare Pages Function (`apps/web/functions/api/[[path]].ts`, logic in `apps/web/edge/proxy.ts`) that forwards to the API through a Cloudflare Tunnel. The API VM has no public ports. The function adds `x-pocketcode-edge` (shared `EDGE_PROXY_SECRET`) and `x-pocketcode-client-ip` (CF-Connecting-IP) and drops browser copies. The API refuses `/api` without the secret (403) and keys per-IP limits on the forwarded address (`platform/clientIp.ts`). `EDGE_PROXY_SECRET` is required in production.
- **Images:** `apps/api/Dockerfile` (entrypoint `serve` / `migrate` / `problems-import`) and `apps/exec-adapter/Dockerfile`; `pnpm deploy --prod`, run with `node --import tsx` (tsx is now a runtime dependency because `@pocketcode/shared` ships TS source), non-root, healthcheck. API 442 MB, exec-adapter 388 MB.
- **Compose:** `infra/deploy/api-vm/compose.yml` (api read-only + cap_drop ALL, migrate in the `ops` profile with its own `MIGRATE_DATABASE_URL`, Redis with password on the private IP, cloudflared in the `edge` profile); `infra/deploy/exec-vm/compose.yml` (adapter, host network next to Judge0).
- **DB roles:** `infra/deploy/db-roles.sql`: `pocketcode_migrate` owns the schema, `pocketcode_app` gets rows only.
- **CI:** `.github/workflows/deploy.yml` (after CI on main: images to GHCR, web artifact → staging → production behind environment approval) and `deploy-env.yml` (`infra/deploy/deploy.sh`, `wrangler pages deploy`, `infra/deploy/smoke.sh`). actionlint clean.
- **Fix:** signup and forgot-password no longer return 500 when the mail provider fails (the account/token already exists; the error is logged without the address). Found while smoke-testing the image.
- **Verified locally:** API image: migrate, `/ready`, 403 without the edge secret, healthy healthcheck; compose up with read-only API; least-privilege roles on a fresh database (migrate, then sign-up, login, sync push/pull, run, export, delete as the app role; DDL refused); proxy → production-config API over HTTP (cookie, session, visitor-keyed limits) in `security.test.ts`; `smoke.sh` against the built web + API containers (9/9, and fails when the origin is unprotected); built app lists problems through the API image. Tests: shared 19, web 70, API 61, exec-adapter 63, e2e 80 (+20 full-stack skipped), shell 193.6 KB.
- **Not verified (needs real infrastructure):** Cloudflare Pages Function runtime and Tunnel, GHCR push, SSH deploy, the workflows themselves, and anything on Judge0. `msgpackr-extract` (optional BullMQ speed-up) does not compile in the image; msgpackr falls back to JS.

## Stage 5 work done (session 4, 2026-11-07)

- **CSP / HSTS / cookies** (commit f3272bc):
  - `apps/web/headers.config.ts` is the one source for the page headers: CSP (`script-src 'self'`, no inline or eval; `style-src` allows `'unsafe-inline'` because CodeMirror and Vaul inject `<style>`), HSTS 2 years (no preload), nosniff, `X-Frame-Options: DENY`, referrer, COOP, permissions, cache rules. Emitted as `dist/_headers` (Cloudflare Pages) and applied by `vite preview`, so the whole e2e suite runs under the production CSP.
  - `security.spec.ts`: headers present; no CSP violation across editor, run console, problems, settings, legal pages and the service worker. Proved it fails when `style-src` is strict.
  - API in production: deny-all CSP on JSON, HSTS 2 years. `security.test.ts` checks HttpOnly + Secure + SameSite=Lax cookie, headers, no `/docs`.
- **Backup restore drill** (commit 06d0cd6): `pnpm --filter @pocketcode/api backup:drill`. Snapshot-consistent dump, restore in a throwaway `postgres:16-alpine`, compares row counts and content hashes of all 17 tables, sequences and migrations. Passed on dev (1,275 rows, 10 s), also with 400 inserts running during the dump. Runbook `docs/runbooks/backup-restore.md`.
- **Security fix: `TRUST_PROXY`.** With `true`, the client IP was the left-most `X-Forwarded-For` entry, which the client writes, so per-IP rate limits and guest quotas could be bypassed by sending a random header. Now `TRUST_PROXY` takes `false`, `true` (tests only, **refused in production**) or proxy addresses/CIDRs. Hop counts are rejected because Fastify ignores them on purpose (a count cannot tell a proxy from a direct client). Test: spoofed headers through the proxy and straight to the origin both hit the same limit.
- **Quota fix:** a refused guest run no longer uses up the shared per-IP hourly quota (one blocked device on a campus NAT used to lock out the other guests). Regression test fails on the old code.
- **k6** (`infra/load/runs.js`, results in `infra/load/README.md`): run lock, guest IP quota and run rate limit are exact under simultaneous requests; 200 runs/min for 2 min: 401/401 correct, p95 turnaround 1.55 s, 0 5xx.
- **Verified (session 4):** lint, format, typecheck; shared 19, web unit 67, API 57, exec-adapter 63 (alone); web e2e 80 passed + 20 full-stack skipped (no live stack this session); shell 193.6 KB gz.
- **Test fix:** the problems "drafts across reloads" e2e only passed when a real API was running (after the reload the service worker fetched `/api` past the mocks). It now blocks the service worker.

## Stage 5 work done (session 3)

- **API:**
  - `GET /me/export`: JSON download of account, prefs, live projects/files and submissions with source. `no-store`, 5/hour.
  - `DELETE /me {password}`: verifies the password (generic 401), deletes the user row so every owned row cascades, ends every session, clears the cookie, and audits `account_deleted` (id only). 5 per 15 min.
  - `purgeTombstones` (sync service): hourly in `main.ts`. A deleted project takes its files; a deleted folder stays while a live file points at it.
- **Web:**
  - `AccountDataSection` under Settings → Account: Download my data, and Delete account. Delete opens a sheet that asks for the password; the confirm button is red.
  - After deletion, `syncControl.forgetAccount()` stops sync and removes the account's synced copies from this device. Projects made without signing in stay.
  - `/privacy` and `/terms` (`features/legal/*.md`, lazy, sanitised Markdown, work offline). Linked from Settings → About and from sign-up.
  - The account pitch no longer says sync is "soon".
- **Verified:** shared 11, web unit 67, API 51 (new `account.test.ts`, tombstone purge), **e2e 88/88 on 4 profiles with FULLSTACK=1**, including "download my data, then delete the account" and axe and 320 px checks on /privacy and /terms. Shell **193.6 KB gz** (the new i18n strings are in the shell).

## Done

### Stage 1 (prototype)

- Monorepo, strict TS, ESLint/Prettier, CI. CodeMirror 6 with lazy languages. SymbolToolbar above the keyboard. `visualViewport` shell. Autosave plus crash journal (ADR 0001).

### Stage 2 (local-first MVP)

- Dexie v2 schema plus migration. Repositories for projects, files, tabs, prefs, meta and drafts.
- Responsive shell: bottom nav / rail / panes, docked console.
- Themes, en/hi i18n, and the Home/Projects/Settings screens.
- Per-tab EditorState cache, files drawer/pane, find/replace, folding, wrap indent, SaveIndicator.
- PWA: update prompt, offline shell, install, `storage.persist`.
- Shell budget guard. E2E with axe at 320 px on 4 profiles.

### Stage 3 (backend + secure execution)

- [x] **ADR 0002:** Judge0 can't run on the M2 (aarch64, cgroup v2), so local execution uses a dev-only Docker sandbox. Judge0 is fully implemented and contract-tested; its sign-off happens on a VM.
- [x] **Infra:**
  - `infra/docker/compose.yml`: Postgres 16 on :54320, Redis 7 on :63790.
  - `infra/judge0/`: pinned compose file, hardened `judge0.conf.example`, and VM steps (cgroup v1 boot flag, ufw egress deny).
- [x] **Shared contract:**
  - `@pocketcode/shared/api`: full Zod, used for server validation and OpenAPI. The web app imports only its types.
  - `forms.ts`: zod/mini form schemas for the web, built from the same constants.
  - `jobs.ts`: queue names, job types, Redis URL parsing.
  - `RUN_LIMITS`, `RUN_QUOTAS`, `RUN_POLL_MS`, plus Judge0 ids and time multipliers in the language registry.
- [x] **API (`apps/api`):** a Fastify 5 modular monolith.
  - Platform:
    - config (refuses unsafe production values)
    - one error shape
    - JSON-only bodies plus an Origin check (CSRF)
    - helmet, Redis rate limits
    - hashed-token sessions (httpOnly, SameSite=Lax, sliding 30 days)
    - audit log
    - OpenAPI from Zod (`docs/openapi.json`, `/api/v1/docs` outside production)
    - `/health` and `/ready`
  - Modules:
    - `auth`: signup without enumeration, login with a per-account lockout, logout, verify, forgot/reset (single-use 30 min token, revokes all sessions), Argon2id, optional HIBP check.
    - `users`: /me, /me/preferences (validated).
    - `projects`: CRUD for projects and files, user_id scoping, 404 for foreign rows, `baseVersion` compare-and-set → 409 VERSION_CONFLICT, recursive soft delete, unique live names (partial index).
    - `execution`: /languages, POST /runs (guest `X-Device-Id`; daily and hourly quotas; one concurrent run), GET /runs/:id with poll backoff, a results worker (idempotent, releases the lock), and a sweeper (stale runs → internal_error; 7-day purge).
  - Drizzle schema with 9 tables plus migrations. The source is never stored with a run.
- [x] **Exec-adapter (`apps/exec-adapter`):**
  - `ExecutionProvider` interface.
  - `DockerSandboxProvider`:
    - compiles in one container and runs in a fresh one
    - no network, read-only root, `cap-drop ALL`, `no-new-privileges`, uid 65534
    - pids, memory=swap, CPU and fsize caps; wall kill; output kill at 1 MB
    - an in-container status line reports exit code, `memory.peak`, OOM and time
    - managed-runtime OOMs map to `memory_limit`
    - refuses to run in production
  - `Judge0Provider`: base64 submit and poll, our limits, network off, full status mapping.
  - BullMQ worker: started/completed reports, retries infrastructure failures, `internal_error` on the final attempt, 30 s job timeout.
- [x] **Web:**
  - `/api` proxy (dev and preview), with the service worker never serving `/api`.
  - A typed API client and a guest device id stored in Dexie.
  - TanStack Query, loaded only in lazy chunks.
  - Run console polls GET /runs with the server's backoff and shows outcome, exit, time and memory.
  - Compile and runtime error locations are tappable and jump to the line: gcc/javac `file:line:col`, node stack frames, Python `File "…", line N`.
  - Auth screens (sign in, sign up, verify, forgot, reset) using React Hook Form and zod/mini, with no open redirects.
  - Settings → Account: signed-in status and sign out.
  - Shell is still **188 KiB gz** (budget 200).

### Stage 4 (problems, in progress)

- [x] **Content:** 37 original problems (`content/problems/<slug>/`), built by `content/problems/_build/build.py` (seeded, deterministic). The `tests/` folders are git-ignored (~67 MB).
- [x] **Shared:** `checkers.ts` (exact / token / float-epsilon), problem API contract (`api/problems.ts`), submit job types in `jobs.ts`, `SUBMIT_QUOTAS`.
- [x] **DB:** problems (generated tsvector + GIN), tags, problem_tags, test_cases, submissions, submission_results, user_problem_status. Migration `0002_problems.sql`.
- [x] **Import CLI:** `problems:import` upserts by slug and skips unchanged packages by content hash.
- [x] **API:**
  - GET /tags, GET /problems (search, tags, difficulty, status, cursor), GET /problems/:slug (samples only)
  - POST /problems/:slug/submissions (sign-in required, one at a time per user, 100/day, 20/min)
  - GET /submissions/:id (owner only), GET /submissions?problem=, GET /me/progress
- [x] **Exec-adapter:** `runBatch` on both providers (Docker: compile once, fresh container per test; Judge0: batch API). `judge()` checks with the shared checkers and stops at the first non-AC.
- [x] **Web:**
  - Problems list: search, filters in the URL, infinite scroll, solved count.
  - Problem page with Statement / Code / Submissions tabs. Statements use sanitised Markdown plus a small TeX-to-Unicode pass (no KaTeX).
  - Samples with Copy and "Use as input".
  - Drafts per problem and language in Dexie, through the same `DocStore` as project files (autosave and crash journal included).
  - Submit opens a verdict sheet. A failed sample shows input/expected/actual; a failed hidden test shows only its number.
  - History with Restore. The shared ⋯ editor menu is on the problem page too.
  - Statements are cached for offline reading (StaleWhileRevalidate).
  - Shell still **191.2 KiB gz** (budget 200).

## Verified results (this machine)

- **Unit and integration:** 11 shared + 43 web + **27 API** (Testcontainers Postgres + Redis) + **53 exec-adapter** tests, all passing.
- **API coverage:**
  - auth flows, enumeration, lockout, reset revoking sessions
  - CSRF (missing or foreign Origin, form/text bodies → 415), rate limits
  - **IDOR on every owner-scoped endpoint**, including runs
  - version conflicts, quotas and the run lock, OpenAPI paths
- **Golden suite** (`pnpm --filter @pocketcode/exec-adapter test:golden`): 6 languages × hello/stdin/CE/RE/TLE/MLE/OLE, all green.
- **Abuse suite:** C and Python fork bombs, infinite output, memory bomb, sleep forever, network (TCP and DNS blocked), writes outside `/tmp` denied with uid 65534, file-size cap. All contained.
- **End to end** (`apps/api/src/scripts/runTimings.ts`): all 6 languages give `5` for `2 3`. C++ with 4 concurrent users: **p50 2.0 s, p95 3.1 s**.
- **Stage 4 (2026-10-29):**
  - Web unit 51/51.
  - Web e2e 68 passed on 4 profiles (12 full-stack tests skipped without `FULLSTACK=1`).
  - **Full-stack e2e 12/12**, including the Stage 4 gate (sign up → search "sum of two" → Python → Submit → Accepted).
  - Manual API checks: Python AC 10/10 in 1.6 s; C++ overflow → WA on hidden test 4 with no details; wrong sample → WA with the diff; progress shows solved = 1.
- **Web e2e (Stage 3):** 56/56 on 4 profiles (backend mocked via Playwright routes). **Full-stack e2e** (`FULLSTACK=1`, real API, worker and sandbox): 8/8. It covers sign-up, real C++ with stdin, tapping a g++ error to jump to its line, a Python traceback, and a guest run.

## Decisions taken (Blueprint defaults unless noted)

- **TypeScript 6.0.3** (typescript-eslint supports <6.1). CI uses Node 22; this machine has Node 26.3.
- **Native selection, no `drawSelection()`** (Blueprint §11). All sheets are modal (a Vaul 1.1.2 limitation). The console docks on wide and landscape screens.
- **ADR 0001** crash journal. **ADR 0002** dev Docker sandbox; Judge0 on a VM.
- **i18n** is a small typed dictionary. **zod/mini** is used for everything the web bundle loads; full Zod only on the server and in OpenAPI.
- **The URL is the home of the current project and file.** Tabs and prefs live in Dexie. Run status lives in the TanStack Query cache; the UI store only holds which run id the console follows.
- **API:** module = `routes.ts` (Zod type provider) + `service.ts`/`repo.ts`.
  - Signup returns 202 for any email; the client then logs in.
  - The exec-adapter has queue access only. Results return over the `run-results` queue to a results worker inside the API process (Blueprint §5/§19).
  - Run source travels only in the job payload, never in the database.
- **Guests** are identified by `X-Device-Id` (random UUID in Dexie). Hourly quotas apply per device and per IP hash.
- **Docker provider memory:** the run container gets 256 MB = swap. JVM `-Xmx192m`, Node `--max-old-space-size=192`.
- **Java** needs `public class Main` (the file is written as Main.java). **TypeScript** runs through Node's built-in type stripping (transpile-only, no type check).
- **Problems (Stage 4):**
  - Checkers run in our code, never in the sandbox. Output-limit-exceeded counts as RE.
  - Submit limits: CPU = problem limit × the language multiplier; wall = 2 × CPU; output cap = min(8 MB, max(1 MB, 2 × largest expected + 64 KB)).
  - Hidden tests stay in the DB and the job payload only. Stdout excerpts and checker messages are stored for samples only.
  - "Solved" keeps the first AC time. "Attempted" never downgrades "solved".
  - Drafts use ids `draft:<slug>:<lang>`. A new draft starts from the language template.
- **Local test runs:** e2e uses 2 workers. The full-stack spec resets the dev Redis rate-limit counters first, because every browser shares one IP behind the Vite proxy.

## Phone check (Stage 3), 2026-10-26

- Your report: "code is not running, output is not giving". **Cause found and fixed:**
  - On plain `http://<LAN-IP>` the page is not a secure context, so `crypto.randomUUID()` (used for the guest device id) does not exist.
  - Run failed before any request was sent. Tests missed it because they run on `localhost`, which counts as secure.
  - It now uses `uuid` v4 (`getRandomValues`), with a regression test.
- Also: the API must list the LAN origin in `APP_ORIGINS` (and `PUBLIC_APP_URL` for email links) when testing from a phone (HANDOFF).
- Sign-up and sign-in from the phone reached the API fine. **Run is not yet re-verified on the phone after the fix.** You moved on to Stage 4.

## Known bugs / limitations

- `exec-adapter` abuse test "python fork bomb via os.fork" failed once when `pnpm test` ran every package in parallel (CPU contention); it passes alone (63/63, twice on 2026-11-07). Watch it in CI.

- Under **Android-UA emulation**, Enter followed instantly by synthetic keys can drop a newline (e2e waits for the new line). Needs a check with real Gboard.
- Maskable icon is the rounded PNG. No welcome carousel or desktop shortcut hints yet.
- Two tabs on one device editing the same file: last save wins (Stage 4 sync handles cross-device conflicts).
- Clipboard menu items need a secure context.
- **Docker sandbox timing** includes container start: about 0.5 s for interpreted languages, about 1 s for C++ and Java. Judge0 numbers will differ.
- Behind the Vite proxy the API sees every browser as 127.0.0.1 (`TRUST_PROXY=false`). Per-IP limits are per machine in dev. Production must list its proxy in `TRUST_PROXY` (Cloudflare Tunnel on the API host: `127.0.0.1`).
- Email links come from the in-memory dev mailer (printed in the API terminal) until `RESEND_API_KEY` is set.

## Open sign-off items (tracked)

- [ ] **Judge0 VM** (`infra/judge0/README.md`): provision an x86 Ubuntu 22.04 VM with cgroup v1, then:
  - run the golden and abuse cases plus `runTimings` with `EXECUTION_PROVIDER=judge0`
  - pass the egress test from both the sandbox and the VM shell
  - Needs a VM from you; this is part of the Stage 5 launch gate.

## Needs real-device check

1–13 from Stages 1–2 still stand (toolbar above the keyboard on iOS/Android, keyboard staying open, autocorrect off, focus zoom, 300-line performance, tab kill, sheet drag, Hindi IME, PWA install, drawer swipe, long-press menus, nav hidden while typing, landscape console).

New in Stage 3:

14. **Sign up / sign in on a phone:** password managers fill email and password; the show-password toggle works; the keyboard doesn't cover the Create account button.
15. **Real Run from a phone** over LAN: run C++, then tap an error location. The sheet closes, the cursor lands on the line, and the keyboard opens.
16. **Run while offline:** "Needs connection", nothing queued.

New in Stage 5:

20. **Screen reader pass:** TalkBack (Android) and VoiceOver (iOS): navigate Home → Problems → a problem → Code → Submit; page changes are announced, the verdict is read, the editor announces its name and the Escape-then-Tab hint, sheets trap and return focus.
21. **Hardware keyboard on a tablet:** Tab through a screen, focus is visible; in the editor, Escape then Tab leaves it.

New in Stage 4:

17. **Problem page on a phone:** the statement reads well (math such as `10¹⁸`, `a₁ … aₙ`), and Copy / "Use as input" on a sample works.
18. **Solve from the phone:** Code tab, pick Python, type, Submit, then see Accepted. Wrong code shows the sample diff.
19. **Draft survives:** type in the Code tab, close the tab or app, reopen the problem, and the code is still there.

## Sync: what exists (session 3)

- **API** (commit 41a1027):
  - `GET /sync/pull?since=` and `POST /sync/push`.
  - The `sync_seq` trigger takes a per-user advisory lock, so a pull can't skip a late commit (a test proves this fails without the lock).
  - Files: accepted on a matching `baseVersion` or identical content; otherwise a conflict that carries the server copy.
  - Projects: last writer wins, except a stale delete, which is refused.
  - A live write revives a deleted parent folder or project.
  - 10 integration tests.
- **Web** (`apps/web/src/data/sync/`):
  - `engine.ts`: push dirty rows of the account's projects (parents first, batched), then pull from the cursor. Pull never overwrites dirty rows. Unresolved conflicts are held back.
  - `conflicts.ts`: Keep mine / Keep theirs / Keep both (`name (conflict).ext`).
  - `controller.ts`, lazy-loaded via `lib/syncControl.ts`. Syncs on start, on coming back online, on show/hide, every 60 s, and 5 s after edits stop, with backoff. It also offers the upload prompt.
  - `setMe()` starts and stops sync.
  - Dexie v3:
    - `projects.dirty` and `projects.ownerId` (null = this device only).
    - A `conflicts` table.
    - `files.remoteRev`. The editor saves with the rev it loaded, so a save based on older pulled text becomes a conflict instead of overwriting.
  - UI:
    - SaveIndicator shows Syncing… / Synced / Sync error.
    - `ConflictBanner` (editor and Settings) opens `ConflictSheet` (a line diff, with Keep both as the primary button).
    - Settings → Account has a sync section: Sync now, and an upload button for device-only projects.
  - Shell is 191.9 KB gz.
- **Decisions:**
  - Hashes are computed on the server, because plain-http phones have no `crypto.subtle`.
  - Projects made while signed out stay on the device until uploaded (a prompt appears once per account, and a button stays in Settings).
  - Sign-out keeps local data.
  - An unresolved conflict keeps the local copy and is never pushed.
  - The server does not purge tombstones yet.

## Verified (2026-10-29, sync)

- **API:** 46 tests, including 10 for sync.
- **Web:** 66 unit tests, including 15 for sync, plus a v2→v3 migration test.
- **Web e2e:** 68 passed (mocked backend).
- **Full-stack e2e:** 16/16 on 4 profiles, including the Stage 4 solve gate and the sync gate.
- **Shell:** 191.9 KB gz.

## Phone check (Stage 4): what to try

Open `http://<LAN-IP>:5173`. See HANDOFF; the API's `APP_ORIGINS` must include that origin.

1. Solve "Sum of Two" and see Accepted.
2. Submit a wrong answer and see the sample diff.
3. A draft survives closing the tab.
4. Sign in on the phone and on the laptop with the same account. A project made on one appears on the other, and "Synced" shows.

## Next steps

1. Your phone check of Stage 4, the screen-reader pass (20) and keyboard check (21).
2. **Needs you, to deploy:** domain; Cloudflare (Pages, Tunnel); managed Postgres in Mumbai with PITR; API VM and Judge0 VM (x86); Resend key; Sentry org; GitHub environments, secrets and variables (`docs/runbooks/deploy.md`, `monitoring.md`). Then first staging deploy with `SKIP_EXEC=1`, restore drill on the managed DB, cookie check, Lighthouse on staging.
3. Watch the problems.spec iPhone SE flake in CI.
4. Optional, behind flags (Blueprint): bookmarks, Google sign-in, AI hints.
5. Judge0 sign-off on the VM (egress test, golden/abuse with `EXECUTION_PROVIDER=judge0`, k6), and fill the operator and grievance officer in the privacy policy.
