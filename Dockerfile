# One image for the bot and the web app. Build: docker compose -f deploy/compose.yml build
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates fonts-dejavu-core && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @kobabot/core exec prisma generate
# Build needs these set to something; the real values come from the server's .env at run time.
RUN cd apps/web && DATABASE_URL=postgresql://x:x@localhost:5432/x SESSION_SECRET=build-only-build-only-build-only-1 \
    WEB_URL=https://koba.games ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 \
    DISCORD_CLIENT_ID=0 DISCORD_CLIENT_SECRET=x DISCORD_TOKEN=x pnpm exec next build

FROM base AS app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
