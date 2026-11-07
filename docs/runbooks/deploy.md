# Runbook: deploy

Blueprint §19 and ADR 0003. Three runtime pieces in Mumbai, plus managed services:

```
browser ──► Cloudflare Pages (static app + /api Function) ──► Cloudflare Tunnel ──► API VM
                                                                                  │ api (+ results worker)
                                                                                  │ redis (queue) ◄── private net ── Execution VM
                                                                                  │ cloudflared                        exec-adapter + Judge0
                                                                                  ▼
                                                                         Managed Postgres (PITR)
```

| Piece           | Where                                   | Files                                                       |
| --------------- | --------------------------------------- | ----------------------------------------------------------- |
| Web + `/api` fn | Cloudflare Pages project                | `apps/web/dist`, `apps/web/functions`, `apps/web/edge`      |
| API VM          | 2 vCPU / 4 GB x86_64, Docker            | `infra/deploy/api-vm/` (compose, env examples)              |
| Execution VM    | 4 vCPU / 8 GB x86_64, cgroup v1, Docker | `infra/judge0/` (Judge0), `infra/deploy/exec-vm/` (adapter) |
| Database        | Managed Postgres 16 with PITR           | roles: `infra/deploy/db-roles.sql`                          |

## Pipeline

`.github/workflows/deploy.yml`, after CI passes on `main`:

1. **build**: API and exec-adapter images to GHCR, tagged with the 12-char commit SHA
   (`linux/amd64`); web `dist` as an artifact.
2. **staging** (GitHub environment `staging`): `deploy.sh` (pull → **migrate** → API → health
   wait → exec-adapter), then Pages deploy (`--branch staging`), then `smoke.sh` on the real domain.
3. **production** (environment `production`, with required reviewers): the approval is the
   "manual promote". Same steps, Pages `--branch main`.

Migrations must be **expand-only** (add tables/columns/indexes; never drop or rename in the same
release), because they run while the previous API version is still serving. Drop old columns in a
later release.

Rollback: re-run the workflow for the previous commit (`workflow_dispatch` on that SHA), or on the
VM set `TAG=<previous>` in `.env` and `docker compose up -d api`. Pages has instant rollback in its
dashboard. Migrations are not rolled back; that is why they are expand-only.

## One-time setup

### Database

1. Create a Postgres 16 database in Mumbai with PITR (7 days) on.
2. As the admin user: `psql "$ADMIN_URL" -v migrate_password="'…'" -v app_password="'…'" -f infra/deploy/db-roles.sql`
3. `MIGRATE_DATABASE_URL` uses `pocketcode_migrate`; the API's `DATABASE_URL` uses `pocketcode_app`
   (rows only, no DDL). Both with `?sslmode=require`.

Tested locally (2026-11-07): migrations as the migrate role, then sign-up, login, sync push/pull
(the `sync_seq` trigger), runs, export and account deletion as the app role; the app role is refused
`CREATE TABLE`, `DROP TABLE` and `ALTER TABLE`.

### API VM

1. Ubuntu 22.04, Docker Engine + compose plugin. Firewall: inbound SSH only (from your IP and the
   CI runner if needed), Redis `6379` only from the execution VM's private IP. No other inbound.
2. `/opt/pocketcode/`: copy `infra/deploy/api-vm/compose.yml`, create `.env` and `api.env` from the
   examples (`chmod 600`). Secrets: `openssl rand -base64 48` for `EDGE_PROXY_SECRET`,
   `IP_HASH_SALT` and `REDIS_PASSWORD`.
3. `docker login ghcr.io` with a token that can only read packages.
4. Cloudflare Zero Trust → Tunnels → create a tunnel, put its token in `.env` (`TUNNEL_TOKEN`), and
   add a public hostname (for example `origin.pocketcode.example`) → `http://api:3000`.
5. Problems: generate the tests anywhere (`python3 -I content/problems/_build/build.py`), copy
   `content/problems` to the VM, then
   `docker compose run --rm -v "$PWD/problems:/content:ro" migrate problems-import /content`
   (uses the migrate role; the importer is idempotent).

### Execution VM

Follow `infra/judge0/README.md` (cgroup v1, Judge0, egress lock), then put
`infra/deploy/exec-vm/compose.yml`, `.env` and `exec.env` in `/opt/pocketcode/`. It never pulls
images: `deploy.sh` streams them over SSH through the API VM (`ssh -J`). Allow SSH to it only from
the API VM's private IP.

### Cloudflare Pages

1. Create the project (direct upload). Custom domain: `pocketcode.example` (production) and
   `staging.pocketcode.example` on the `staging` branch alias.
2. Settings → Variables (Production and Preview separately): `API_ORIGIN` (the tunnel hostname
   with `https://`) and `EDGE_PROXY_SECRET` (encrypted; same value as that environment's API).
3. Cloudflare dashboard: SSL "Full (strict)", "Always Use HTTPS" on.

### GitHub

Environments `staging` and `production` (production: required reviewers). In each:

| Kind     | Name                                     | Value                                                     |
| -------- | ---------------------------------------- | --------------------------------------------------------- |
| secret   | `DEPLOY_SSH_KEY`                         | private key allowed on both VMs (ed25519)                 |
| secret   | `SSH_KNOWN_HOSTS`                        | `ssh-keyscan` output for both VMs                         |
| secret   | `CLOUDFLARE_API_TOKEN`                   | token with "Cloudflare Pages: Edit" only                  |
| variable | `CLOUDFLARE_ACCOUNT_ID`, `PAGES_PROJECT` |                                                           |
| variable | `API_SSH`                                | `deploy@<api-vm>`                                         |
| variable | `EXEC_SSH`                               | `deploy@<exec-vm-private-ip>`                             |
| variable | `APP_URL`                                | `https://pocketcode.example` / `https://staging…`         |
| variable | `API_ORIGIN_URL`                         | the tunnel hostname, for the "origin refuses" smoke check |
| variable | `SKIP_EXEC`                              | `1` until the execution VM exists                         |

## Checks after the first deploy (launch gate)

- `infra/deploy/smoke.sh https://pocketcode.example https://origin.pocketcode.example` passes
  (the workflow runs it each time).
- Sign in on the real domain and check the cookie in devtools: `HttpOnly`, `Secure`,
  `SameSite=Lax`, no `Domain`.
- Restore drill against the managed database (`docs/runbooks/backup-restore.md`), logged.
- k6 (`infra/load/README.md`) against staging with `EXECUTION_PROVIDER=judge0`. Staging runs with
  `NODE_ENV=production`, so per-IP faking needs a dedicated load-test stack instead.

## Rotating `EDGE_PROXY_SECRET`

Set the new value on the Pages environment and in `api.env`, then `docker compose up -d api` and
redeploy Pages (Functions read variables at deploy). Expect a few seconds of 403s between the two.
