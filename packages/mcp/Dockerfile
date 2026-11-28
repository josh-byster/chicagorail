# Chicago Rail MCP server. Build context is the repo root:
#   dokku builder-dockerfile:set chicagorail-mcp dockerfile-path packages/mcp/Dockerfile
FROM node:24-slim

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/transit/package.json packages/transit/
COPY packages/api/package.json packages/api/
COPY packages/mcp/package.json packages/mcp/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter "@chicagorail/mcp..."

# The API definition (and the transit schemas it uses) is the typed client's contract
COPY packages/transit/src packages/transit/src
COPY packages/api/src packages/api/src
COPY packages/mcp/src packages/mcp/src

ENV NODE_ENV=production PORT=5000 API_URL=https://next-api.chicagorail.app
EXPOSE 5000
USER node
CMD ["node", "--enable-source-maps", "packages/mcp/src/main.ts"]
