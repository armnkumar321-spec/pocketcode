# syntax=docker/dockerfile:1.7
# PocketCode exec-adapter for the execution VM, next to Judge0 (EXECUTION_PROVIDER=judge0).
#   docker build -f apps/exec-adapter/Dockerfile -t pocketcode-exec-adapter .
# The Docker sandbox provider refuses production and is not usable from this image (no Docker CLI).
ARG NODE_IMAGE=node:22.21-bookworm-slim

FROM ${NODE_IMAGE} AS build
RUN npm install -g pnpm@12.11.2
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/exec-adapter/package.json apps/exec-adapter/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @pocketcode/exec-adapter...
COPY packages/shared packages/shared
COPY apps/exec-adapter apps/exec-adapter
RUN pnpm deploy --legacy --filter @pocketcode/exec-adapter --prod /out \
 && rm -rf /out/test /out/vitest.config.ts

FROM ${NODE_IMAGE}
ENV NODE_ENV=production EXECUTION_PROVIDER=judge0
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
CMD ["node", "--import", "tsx", "src/main.ts"]
