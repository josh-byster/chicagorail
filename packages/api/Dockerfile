# Chicago Rail API v1. Build context is the repo root:
#   dokku builder-dockerfile:set chicagorail-api-v1 dockerfile-path packages/api/Dockerfile
# Node 24 runs the TypeScript sources directly (type stripping), so there is no build step.
FROM node:24-slim

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/transit/package.json packages/transit/
COPY packages/api/package.json packages/api/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter "@chicagorail/api..."

COPY packages/transit/src packages/transit/src
COPY packages/api/src packages/api/src
COPY packages/api/deploy/app.json app.json
# The bundled schedule: served at startup until the hourly download succeeds
COPY schedule schedule
# The L's schedule. Without it the API runs, but only with Metra
COPY schedule-cta schedule-cta

ENV NODE_ENV=production PORT=5000 SCHEDULE_DIR=/app/schedule CTA_SCHEDULE_DIR=/app/schedule-cta
EXPOSE 5000
USER node
CMD ["node", "--enable-source-maps", "packages/api/src/main.ts"]
