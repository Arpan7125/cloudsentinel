# syntax=docker/dockerfile:1
#
# CloudSentinel: API + built dashboard in one image.
#   docker compose up -d --build
# Secrets (JWT_SECRET, ADMIN_PASSWORD, ...) come from the environment at run
# time (docker compose reads .env); none are copied into the image.

ARG NODE_VERSION=22

# ---- 1. Build the dashboard ------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- 2. Production dependencies only --------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- 3. Runtime -------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production \
    SERVE_WEB=true \
    PORT=3001 \
    CLOUDSENTINEL_DB_PATH=/data/cloudsential.db \
    CLOUDSENTINEL_BACKUP_DIR=/data/backups
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.js ./
COPY server ./server
COPY scripts ./scripts
COPY --from=build /app/dist ./dist

# Run as the image's unprivileged "node" user. It owns only the data volume
# and the log folder; the application code stays read-only to it.
RUN rm -rf server/__tests__ \
 && mkdir -p /data/backups /app/logs \
 && chown -R node:node /data /app/logs
USER node

# The database and its backups live here; mount a volume so they survive
# container replacement.
VOLUME ["/data"]
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# node directly (not npm) so SIGTERM from `docker stop` reaches the server,
# which then flushes pending database writes before exiting.
CMD ["node", "scripts/start.mjs"]
