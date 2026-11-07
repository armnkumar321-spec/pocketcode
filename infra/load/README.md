# Load tests (k6)

Launch gate (Blueprint §16): rate limits and quotas verified under load. §18: run queue under a
burst of about 200 runs/min.

`runs.js` has two scenarios:

- **limits** fires simultaneous requests and checks each limit is exact under a race:
  - one run at a time per user: 10 simultaneous runs from one user → exactly 1 accepted;
  - guest hourly quota per IP: 25 devices on one IP at once → exactly 10 accepted;
  - `POST /runs` rate limit: 35 users on one IP at once → exactly 30 get through.
- **burst** sends `RATE` runs per minute (default 200) for `DURATION` (default 2m) from `USERS`
  signed-in users (default 60), each on its own client IP, and polls every run to its result.
  Mix: Python 50 %, C++ 30 %, JavaScript 20 %. Thresholds: no 5xx, > 99 % of runs print `5`,
  p95 turnaround (queue + compile + run) < 8 s.

## Run it locally

Docker Desktop running, compose Postgres/Redis up, sandbox images pulled (see HANDOFF).

```bash
# Clear limit counters left by earlier runs (dev Redis only).
docker exec pocketcode-redis-1 sh -c "for p in 'pc:rl:*' 'q:run:*' 'lock:run:*'; do redis-cli --scan --pattern \"\$p\" | xargs -r redis-cli del >/dev/null; done"
```

```bash
TRUST_PROXY=true LOG_LEVEL=warn pnpm --filter @pocketcode/api start
```

```bash
CONCURRENCY=4 pnpm --filter @pocketcode/exec-adapter start
```

```bash
docker run --rm -v "$PWD/infra/load:/load:ro" grafana/k6:1.2.0 run /load/runs.js
```

Options via `-e`: `BASE_URL` (default `http://host.docker.internal:3000`), `RATE`, `DURATION`,
`USERS`, `ORIGIN`.

**Why `TRUST_PROXY=true`:** the script gives each simulated client its own IP through
`X-Forwarded-For`. That setting lets any client choose its IP, so the API refuses it in production.
Run this only against a local stack or a dedicated load-test stack, never production.

## Results

### 2026-11-07, local (Apple M2, 8 cores; Docker sandbox, `CONCURRENCY=4`)

Defaults: 200 runs/min for 2 min, 60 users. **All thresholds passed.**

| Check                                               | Result                             |
| --------------------------------------------------- | ---------------------------------- |
| Run lock: 10 simultaneous runs from one user        | 1 accepted, 9 × 429 (exact)        |
| Guest hourly quota: 25 devices on one IP at once    | 10 accepted, 15 × 429 (exact)      |
| `POST /runs` rate limit: 35 users on one IP at once | 30 through, 5 × 429 (exact)        |
| Burst runs that printed `5`                         | 401 / 401                          |
| Turnaround (queue + compile + run)                  | p50 0.52 s, p95 1.55 s, max 2.09 s |
| API latency (all requests)                          | p95 17 ms, max 39 ms               |
| 5xx                                                 | 0                                  |

`http_req_failed` showed 1.7 % (29 requests): exactly the 9 + 15 + 5 refusals the limits scenario
expects.

This is the dev Docker sandbox, not Judge0 (ADR 0002). Repeat on the execution VM with
`EXECUTION_PROVIDER=judge0` and on staging before launch; record the row here.
