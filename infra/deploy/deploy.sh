#!/usr/bin/env bash
# Deploys one image tag to one environment's VMs (Blueprint §19). Called by
# .github/workflows/deploy-env.yml; also works by hand from a machine with the SSH keys.
#
#   deploy.sh <tag>
#
# Env:
#   API_SSH      user@api-vm                  (public SSH of the API VM)
#   EXEC_SSH     user@exec-vm-private-ip      (reached through the API VM: the exec VM has no
#                                              public SSH and no outbound internet)
#   API_IMAGE    ghcr.io/<owner>/pocketcode-api
#   EXEC_IMAGE   ghcr.io/<owner>/pocketcode-exec-adapter
#   DEPLOY_DIR   /opt/pocketcode (default)    compose.yml + .env + api.env (or exec.env) live here
#   SKIP_EXEC=1  deploy the API VM only
#
# Order: migrate first (expand-only migrations, so the running API keeps working), then the API,
# then the exec-adapter. Fails if the new API does not become healthy.
set -euo pipefail

tag=${1:?usage: deploy.sh <tag>}
dir=${DEPLOY_DIR:-/opt/pocketcode}
: "${API_SSH:?}" "${API_IMAGE:?}"

echo "== API VM ($API_SSH): $API_IMAGE:$tag"
ssh "$API_SSH" bash -s -- "$tag" "$dir" <<'REMOTE'
set -euo pipefail
tag=$1; cd "$2"
sed -i "s/^TAG=.*/TAG=$tag/" .env
docker compose pull api
docker compose --profile ops run --rm migrate
docker compose up -d redis api
docker compose --profile edge up -d cloudflared
for _ in $(seq 1 45); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)")
  [ "$status" = healthy ] && { echo "api healthy"; exit 0; }
  sleep 2
done
docker compose logs --tail 80 api
echo "api did not become healthy" >&2
exit 1
REMOTE

if [ "${SKIP_EXEC:-0}" = 1 ]; then exit 0; fi
: "${EXEC_SSH:?}" "${EXEC_IMAGE:?}"
echo "== Exec VM ($EXEC_SSH via $API_SSH): $EXEC_IMAGE:$tag"
docker pull "$EXEC_IMAGE:$tag"
docker save "$EXEC_IMAGE:$tag" | gzip | ssh -J "$API_SSH" "$EXEC_SSH" 'gunzip | docker load'
ssh -J "$API_SSH" "$EXEC_SSH" bash -s -- "$tag" "$dir" <<'REMOTE'
set -euo pipefail
tag=$1; cd "$2"
sed -i "s/^TAG=.*/TAG=$tag/" .env
docker compose up -d exec-adapter
sleep 5
docker compose ps exec-adapter --format '{{.State}}' | grep -q running || { docker compose logs --tail 50 exec-adapter; exit 1; }
echo "exec-adapter running"
REMOTE
