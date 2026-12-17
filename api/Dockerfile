# ==============================================================================
# Production Dockerfile for Ilays Academy EMP Backend API
# Multi-stage build for minimal attack surface and small image size
# ==============================================================================

# --- Stage 1: Build & Dependencies ---
FROM node:22-alpine AS builder

WORKDIR /app

# Install openssl for Prisma engine
RUN apk add --no-cache openssl libc6-compat

# Install dependencies
COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci

# Copy source code and config
COPY tsconfig.json ./
COPY src ./src/

# Generate Prisma Client and compile TypeScript
RUN npx prisma generate
RUN npm run build

# Prune dev dependencies for production runtime
RUN npm prune --production

# --- Stage 2: Production Runtime ---
FROM node:22-alpine AS runner

WORKDIR /app

# Install dumb-init and curl for graceful signals and health checks
RUN apk add --no-cache dumb-init curl openssl libc6-compat

ENV NODE_ENV=production
ENV PORT=4000

# Create dedicated unprivileged user for security
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 empuser

# Create persistent storage folder and set permissions
RUN mkdir -p /app/storage && chown -R empuser:nodejs /app/storage

# Copy compiled files and production dependencies
COPY --from=builder --chown=empuser:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=empuser:nodejs /app/dist ./dist
COPY --from=builder --chown=empuser:nodejs /app/prisma ./prisma
COPY --from=builder --chown=empuser:nodejs /app/package.json ./package.json

USER empuser

EXPOSE 4000

# Health check to ensure service is responding
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:4000/api/v1/health || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["sh", "-c", "(./node_modules/.bin/prisma migrate resolve --rolled-back 20261210222000_fees_ledger_approvals_transfers >/dev/null 2>&1 || true) && ./node_modules/.bin/prisma migrate deploy && node dist/index.js"]
