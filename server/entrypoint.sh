#!/bin/sh
set -e

PRISMA_BIN="$(find /app/node_modules/.pnpm/node_modules/.bin/prisma -type f 2>/dev/null || find /app/node_modules -name 'prisma' -path '*/bin/prisma' -type f 2>/dev/null | head -1)"

if [ -n "$PRISMA_BIN" ] && [ -f "$PRISMA_BIN" ]; then
  echo "Running prisma migrate deploy..."
  "$PRISMA_BIN" migrate deploy
else
  echo "Warning: prisma binary not found, skipping migrate deploy"
fi

echo "Ensuring bootstrap admin account exists..."
node dist/scripts/seed-admin.js

exec node dist/app.js
