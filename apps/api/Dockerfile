# syntax=docker/dockerfile:1.7
# PocketCode API (+ results worker). Build from the repo root:
#   docker build -f apps/api/Dockerfile -t pocketcode-api .
# Run:      docker run --env-file api.env pocketcode-api
# Migrate:  docker run --env-file api.env pocketcode-api migrate   (a separate deploy step, Blueprint §19)
ARG NODE_IMAGE=node:22.21-bookworm-slim

FROM ${NODE_IMAGE} AS build
RUN npm install -g pnpm@12.11.2
WORKDIR /repo
# Manifests first so the dependency layer is cached across source changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/exec-adapter/package.json apps/exec-adapter/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @pocketcode/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
# A self-contained copy: production dependencies only, @pocketcode/shared copied in.
RUN pnpm deploy --legacy --filter @pocketcode/api --prod /out \
 && rm -rf /out/test /out/vitest.config.ts

FROM ${NODE_IMAGE}
# The commit SHA, so error reports name the release (CI passes it).
ARG RELEASE=dev
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 RELEASE=${RELEASE}
WORKDIR /app
COPY --from=build --chown=node:node /out ./
COPY --chmod=755 apps/api/docker-entrypoint.sh /usr/local/bin/entrypoint
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["entrypoint"]
CMD ["serve"]
