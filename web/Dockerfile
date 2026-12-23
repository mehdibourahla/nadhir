# syntax=docker/dockerfile:1

FROM oven/bun:1.3.14 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
ARG VITE_SUPABASE_PROJECT_ID
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
RUN rm -f .env .env.local && bun run build && grep -rqF "$VITE_SUPABASE_URL" .output/public/assets

FROM node:24-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-dejavu-core tini \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000 SHARE_CHROME_BIN=/usr/bin/chromium HOME=/tmp
COPY --from=build /app/.output ./.output
USER node
EXPOSE 3000
ENTRYPOINT ["tini", "--"]
CMD ["node", ".output/server/index.mjs"]
