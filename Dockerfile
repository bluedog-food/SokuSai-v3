# webとworkerは、同じイメージを別のコマンドで起動する
#   web:       既定のコマンド
#   worker:    node worker/index.ts
#   DBの更新:  node scripts/migrate.ts
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS dependencies
RUN pnpm install --frozen-lockfile --prod

FROM node:24-bookworm-slim
# 共有カードの文字に使う日本語フォント
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
COPY db ./db
COPY domain ./domain
COPY scripts ./scripts
COPY server ./server
COPY worker ./worker
USER node
EXPOSE 3000
CMD ["node", "server/index.ts"]
