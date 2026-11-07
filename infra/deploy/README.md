# Deploy

See `docs/runbooks/deploy.md` (setup, pipeline, rollback) and ADR 0003 (why `/api` goes through a
Pages Function and a Cloudflare Tunnel).

| Path           | What                                                                      |
| -------------- | ------------------------------------------------------------------------- |
| `api-vm/`      | Compose for the API VM: api, migrate (ops profile), redis, cloudflared    |
| `exec-vm/`     | Compose for the exec-adapter on the execution VM (next to `infra/judge0`) |
| `db-roles.sql` | Least-privilege Postgres roles: schema owner vs app                       |
| `deploy.sh`    | Pull → migrate → API (health wait) → exec-adapter, for one image tag      |
| `smoke.sh`     | Post-deploy checks on the real domain (CSP, HSTS, API, origin refusal)    |
