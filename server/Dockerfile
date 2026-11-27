# ─── Stage 1: Build ─────────────────────────────────────────
FROM node:22-bookworm-slim AS builder

# Build tools for native bindings (postgres driver, etc.)
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Install all dependencies (including devDependencies for build)
RUN pnpm install --frozen-lockfile

# Copy source code and Prisma schema
COPY src/ src/
COPY tsconfig.json prisma.config.ts ./
COPY prisma/ prisma/

# Generate Prisma client (outputs JS + native binary to src/generated/prisma/)
RUN pnpm db:generate

# Build Fastify API (tsc compiles TS → dist/, but ignores generated JS & .node files)
RUN pnpm build

# Copy ENTIRE generated Prisma client (JS files + .node binary + schema)
# tsc ne traite pas les .js déjà générés ni les .node, il faut donc les copier manuellement
RUN mkdir -p dist/generated && \
    cp -r src/generated/prisma dist/generated/prisma

# ─── Stage 2: Production ────────────────────────────────────
FROM node:22-bookworm-slim AS production

RUN corepack enable && corepack prepare pnpm@latest --activate

# OpenSSL requis par Prisma au runtime, curl pour healthcheck, et step CLI pour mTLS
RUN apt-get update && \
    apt-get install -y --no-install-recommends openssl curl ca-certificates && \
    curl -LO https://github.com/smallstep/cli/releases/download/v0.28.2/step_linux_0.28.2_amd64.tar.gz && \
    tar -xf step_linux_0.28.2_amd64.tar.gz && \
    install -m 0755 step_0.28.2/bin/step /usr/local/bin/step && \
    rm -rf step_0.28.2 step_linux_0.28.2_amd64.tar.gz /var/lib/apt/lists/*

# Non-root user for security.
# UID/GID are pinned to 999 so the docker-compose `storage-init` service
# can deterministically chown the secure_storage volume to match this
# user, regardless of the base image's default user allocation.
RUN groupadd --system --gid 999 appuser && \
    useradd --system --uid 999 --gid 999 --no-create-home appuser

WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy built output from builder (includes generated Prisma client)
COPY --from=builder /app/dist dist/

# Copy Prisma schema (utile pour migrations runtime éventuelles)
COPY --from=builder /app/prisma prisma/

COPY entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

# Ownership pour l'utilisateur non-root
RUN chown -R appuser:appuser /app

# Switch to non-root user
USER appuser

EXPOSE 3000

CMD ["/entrypoint.sh"]
