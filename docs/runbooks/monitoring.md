# Runbook: monitoring

Blueprint §19: Sentry for errors, an uptime check, and logs. All of it is off until configured.

## What reports what

| Signal                                       | Where it comes from                                                        |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| Web crashes (uncaught errors, route crashes) | `apps/web/src/lib/errorReporting.ts` → Sentry (lazy chunk, after idle)     |
| API 5xx                                      | `platform/errors.ts` → `deps.reporter` → Sentry, tagged with route pattern |
| API crash on boot / uncaught                 | Sentry's uncaught-exception handlers                                       |
| Results worker job failure                   | `main.ts` (`worker.on('failed')`)                                          |
| **Execution tier broken**                    | API reports runs ending `internal_error` and submissions judged `IE`       |
| **Exec-adapter or queue down**               | API sweeper reports runs that timed out without a result                   |
| App, API through the edge, origin readiness  | `.github/workflows/uptime.yml` every 10 min (plus an external monitor)     |
| Logs                                         | `docker compose logs` on each VM (JSON, ids only)                          |

The execution VM has no outbound internet, so it does not talk to Sentry. Its failures show up
through the API (the last two rows); the details are in its own logs
(`docker compose logs exec-adapter` on that VM).

## Privacy (Blueprint §15)

Nothing about the user leaves in a report: no code, stdin/stdout, emails, cookies, IPs or query
strings.

- Sentry 11 collects request bodies, queue job arguments and local variables by default. All of
  that is off (`PRIVATE_DATA_COLLECTION` in `packages/shared/src/telemetry.ts`), the server uses no
  auto-instrumentation (`defaultIntegrations: false`), and every event and breadcrumb passes
  `scrubEvent` / `scrubBreadcrumb`.
- Database errors carry values (Drizzle's `params:` in the message, Postgres `detail`). They are
  redacted in logs (`serializeError`) and in reports (`redactError`).
- Tests prove it: `security.spec.ts` (browser envelope), `monitoring.test.ts` (real Sentry client
  against a local ingest; log stream after a failed query), `telemetry.test.ts`.

In the Sentry project settings also turn on: "Prevent storing of IP addresses", data scrubbing
defaults, and 90-day retention (the privacy policy promises 90 days).

## Setup

1. Sentry: one organisation, projects `pocketcode-web` and `pocketcode-api`.
2. GitHub repository variable `SENTRY_DSN_WEB` (the web DSN is public by design). The build adds
   its ingest origin to the page CSP (`connect-src`), and nothing else.
3. API VM `api.env`: `SENTRY_DSN`, `SENTRY_ENVIRONMENT=staging|production`. The image already
   carries `RELEASE=<commit>`.
4. Alerts in Sentry: new issue → email; more than 10 events in 5 minutes on `task:exec-run` or
   `task:run-sweeper` → email/phone (the execution tier is down).
5. Uptime: repository variable `UPTIME_TARGETS` (see the workflow). GitHub can delay scheduled
   runs, so also add an external monitor (Grafana Cloud synthetic checks or UptimeRobot, free tier)
   on the same three URLs: `<app>/`, `<app>/api/v1/languages`, `<origin>/ready`.

## When something fires

| Symptom                                      | First checks                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Uptime: `<app>/` fails                       | Cloudflare status; Pages deployment list (roll back there)                                                         |
| `<app>/api/...` fails, `<origin>/ready` OK   | Pages Function variables (`API_ORIGIN`, `EDGE_PROXY_SECRET` match the API); Function logs in the Pages dashboard   |
| `<origin>/ready` fails or shows `db:false`   | API VM: `docker compose ps`, `logs api`; managed Postgres status and connection limit                              |
| `redis:false`                                | `docker compose logs redis`; disk space (AOF)                                                                      |
| Many `task:exec-run` / `run-sweeper` reports | Exec VM: `docker compose logs exec-adapter`, Judge0 `/about` with the auth token; Redis reachable from the exec VM |
| 5xx spike after a deploy                     | Roll back: previous tag in `.env`, `docker compose up -d api` (runbook `deploy.md`)                                |
