# ADR 0003: Same-origin /api through a Pages Function, API behind Cloudflare Tunnel

Status: accepted (2026-11-07)

## Context

Blueprint §19 puts the web app on Cloudflare Pages and the API (with the results worker) on a VM in
Mumbai. It does not say how the browser reaches the API. The app already assumes one origin:

- the session cookie is httpOnly, `SameSite=Lax`, host-only, and the CSRF guard checks `Origin`;
- the API client calls relative `/api/v1/...` paths, the CSP has `connect-src 'self'`, and the
  service worker caches problem statements by same-origin `/api` paths;
- per-IP rate limits and guest quotas need the real visitor address.

## Decision

1. **`/api/*` on the app's own domain is a Pages Function** (`apps/web/functions/api/[[path]].ts`,
   logic in `apps/web/edge/proxy.ts`). It forwards to `API_ORIGIN`, the hostname of a Cloudflare
   Tunnel to the API VM.
2. **The API VM has no public ports.** `cloudflared` dials out to Cloudflare; Redis listens only on
   the private network for the execution VM.
3. **The function proves itself and passes the visitor address**: it adds `x-pocketcode-edge`
   (`EDGE_PROXY_SECRET`, shared with the API) and `x-pocketcode-client-ip` (Cloudflare's
   `CF-Connecting-IP`), after dropping any copies the browser sent.
4. **The API refuses `/api` without the secret** when `EDGE_PROXY_SECRET` is set (required in
   production), and keys per-IP limits on the forwarded address. `/health` and `/ready` stay open.
   So the tunnel hostname, which is public on Cloudflare, cannot be used to skip the edge or choose
   an IP.

## Alternatives considered

- **API on `api.<domain>`** (cross-origin, same-site): needs CORS with credentials, a preflight
  before every JSON mutation (an extra round trip on 4G), a base URL in the client, and changes to
  the CSP and service worker routes.
- **Serve the static app from the API VM (Caddy)** instead of Pages: one origin without a
  function, but drops the CDN and free static hosting the Blueprint chose, and puts the shell
  behind the same small VM as the API.
- **`TRUST_PROXY` hop counts / `X-Forwarded-For`**: a count cannot tell our proxy from a client
  that connects directly (Fastify ignores counts for that reason), and a Worker's subrequest does
  not carry the visitor in a header the origin can trust. A shared secret is explicit and testable.

## Consequences

- Every API call takes one extra hop (Pages Function → tunnel). Both run at the Cloudflare edge,
  so the cost is small; measure it on staging.
- Rotating `EDGE_PROXY_SECRET` needs both sides: set the new value on the Pages project and the
  API at the same time (brief 403s otherwise). Runbook: `docs/runbooks/deploy.md`.
- Pages Functions requests count toward the Workers free tier (100k/day). Polling for runs is the
  main consumer; watch it after launch.
- Tested here: `edge/proxy.test.ts` (unit) and `apps/api/test/security.test.ts`, which sends
  requests through the real proxy code to a production-config API over HTTP. The Cloudflare parts
  themselves (Pages, Tunnel) are only testable on staging.
