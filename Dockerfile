FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN pnpm install --frozen-lockfile --filter server...
ENV NODE_ENV=production DATA_DIR=/data PORT=3001
RUN mkdir /data && chown node /data
USER node
VOLUME /data
EXPOSE 3001
WORKDIR /app/apps/server
CMD ["node", "--import", "tsx", "src/main.ts"]
