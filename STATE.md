# PocketCode: STATE

_Last updated: 2026-10-26 (session 2)_

## Current stage

**Stage 3: Backend + secure execution. Done locally with the Docker sandbox provider (ADR 0002).**
Every Stage 3 "done when" item passes on this machine:

- all 6 languages run end to end
- abuse cases are contained
- IDOR tests are green
- p95 run time is 3.1 s, against an 8 s target

Two items stay open and are tracked below:

- **Judge0 sign-off on a Linux VM.** This needs a VM you provision.
- **Real-device check of the new Stage 3 UI.**

Earlier stages: Stage 1 is done (phone check OK, 2026-10-25). Stage 2 is done in emulation; you OK'd moving on to Stage 3 on 2026-10-26 without per-item results.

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
- **Web e2e:** 56/56 on 4 profiles (backend mocked via Playwright routes). **Full-stack e2e** (`FULLSTACK=1`, real API, worker and sandbox): 8/8. It covers sign-up, real C++ with stdin, tapping a g++ error to jump to its line, a Python traceback, and a guest run.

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
- **Local test runs:** e2e uses 2 workers. The full-stack spec resets the dev Redis rate-limit counters first, because every browser shares one IP behind the Vite proxy.

## Phone check (Stage 3), 2026-10-26

- Your report: "code is not running, output is not giving". **Cause found and fixed:**
  - On plain `http://<LAN-IP>` the page is not a secure context, so `crypto.randomUUID()` (used for the guest device id) does not exist.
  - Run failed before any request was sent. Tests missed it because they run on `localhost`, which counts as secure.
  - It now uses `uuid` v4 (`getRandomValues`), with a regression test.
- Also: the API must list the LAN origin in `APP_ORIGINS` (and `PUBLIC_APP_URL` for email links) when testing from a phone (HANDOFF).
- Sign-up and sign-in from the phone reached the API fine. **Run is not yet re-verified on the phone after the fix.** You moved on to Stage 4.

## Known bugs / limitations

- Under **Android-UA emulation**, Enter followed instantly by synthetic keys can drop a newline (e2e waits for the new line). Needs a check with real Gboard.
- Maskable icon is the rounded PNG. No welcome carousel or desktop shortcut hints yet.
- Two tabs on one device editing the same file: last save wins (Stage 4 sync handles cross-device conflicts).
- Clipboard menu items need a secure context.
- **Docker sandbox timing** includes container start: about 0.5 s for interpreted languages, about 1 s for C++ and Java. Judge0 numbers will differ.
- Behind the Vite proxy the API sees every browser as 127.0.0.1 (`TRUST_PROXY=false`). Per-IP limits are per machine in dev. Production needs `TRUST_PROXY=true` behind its proxy.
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

## In progress (Stage 4 started, WIP checkpoint)

- **Done:**
  - `packages/shared/src/checkers.ts`: exact / token / float-epsilon checkers, 8 tests.
  - `content/problems/_build/build.py`: **37 original problems** (20 easy, 13 medium, 4 hard) with statements, samples, seeded generators and reference solutions. 240 tests in total.
  - Output: `content/problems/<slug>/{meta.yaml, statement.md, tests/}`.
  - `tests/` folders are git-ignored (about 67 MB). Rebuild with `python3 -I content/problems/_build/build.py` (deterministic).
- Lint, typecheck and unit tests were green at the last Stage 3 commit. Only shared checkers and content were added since.

## Next 5 steps

1. **DB (API):** add Drizzle tables, then `db:generate` and a migration.
   - Tables: problems (slug, title, statement_md, input_format, output_format, constraints_md, difficulty, time_limit_ms, memory_limit_kb, checker, float_epsilon, status, search tsvector + GIN), tags, problem_tags, test_cases (ordinal, is_sample, input, expected_output), submissions (verdict enum queued/running/AC/WA/TLE/MLE/RE/CE/IE, passed/total, max time/memory, first failed ordinal + is_sample), submission_results, user_problem_status.
   - Plus `seq` columns on projects/files and a `sync_seq` sequence for sync.
2. **Import CLI:** `apps/api/src/scripts/importProblems.ts` reads `content/problems/*` (meta.yaml via the `yaml` package; statement.md split on `## Input/Output/Constraints`; `sample-NN` files are samples). It upserts by slug and replaces test cases in a transaction.
3. **API:**
   - GET /problems (q, tags, difficulty, status, cursor) and GET /problems/:slug (samples only, **never hidden tests**).
   - POST /problems/:slug/submissions: a `submit` job carrying the tests; the exec-adapter's `runBatch` compiles once, runs each test, checks with the shared checkers and stops at the first non-AC.
   - GET /submissions/:id and /submissions?problem=, GET /me/progress.
   - Tests that verify hidden data never appears in any response.
4. **Web:**
   - Problems list (filters, search) and a problem page (Statement | Code | Submissions), with Markdown sanitised by rehype-sanitize.
   - Samples with Copy and "Use as input".
   - Drafts per problem and language: generalise `editorSession` to a doc store with `draft:` ids.
   - Submit with a verdict sheet, history, solved badges.
5. **Sync engine** (Blueprint §14):
   - push/pull with version + hash, tombstones
   - conflict sheet (Keep mine / theirs / both)
   - anonymous → account upload prompt
   - two-device e2e
