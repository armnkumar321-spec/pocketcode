#!/usr/bin/env bash
# Post-deploy checks on the real domain (launch gate: CSP, HSTS and cookie flags on the
# production setup; origin not reachable around the edge).
#
#   smoke.sh https://pocketcode.example [https://api-origin.example]
set -euo pipefail
app=${1:?usage: smoke.sh <app-url> [api-origin-url]}
origin=${2:-}
fail=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }

page=$(curl -sS -D - -o /dev/null "$app/")
check "page CSP has script-src 'self'" "grep -qi \"^content-security-policy:.*script-src 'self'\" <<<\"\$page\""
check "page HSTS"                      "grep -qi '^strict-transport-security: max-age=63072000' <<<\"\$page\""
check "page nosniff"                   "grep -qi '^x-content-type-options: nosniff' <<<\"\$page\""
check "page frame-ancestors none"      "grep -qi \"frame-ancestors 'none'\" <<<\"\$page\""

api=$(curl -sS -D - -o /tmp/smoke-languages.json "$app/api/v1/languages")
check "GET /api/v1/languages is 200"   "grep -q '^HTTP/[0-9.]* 200' <<<\"\$api\""
check "API answers JSON languages"     "grep -q '\"cpp17\"' /tmp/smoke-languages.json"
check "API HSTS"                       "grep -qi '^strict-transport-security:' <<<\"\$api\""

me=$(curl -sS -o /dev/null -w '%{http_code}' "$app/api/v1/me")
check "GET /api/v1/me signed out is 401" "[ \"$me\" = 401 ]"

# A login with a wrong password must not set a cookie; cookie flags are covered by the API tests
# and checked by hand once with a real account (runbook).
if [ -n "$origin" ]; then
  direct=$(curl -sS -o /dev/null -w '%{http_code}' "$origin/api/v1/languages")
  check "origin refuses /api without the edge secret (403)" "[ \"$direct\" = 403 ]"
fi
exit $fail
