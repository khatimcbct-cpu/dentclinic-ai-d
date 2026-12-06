#!/usr/bin/env bash
# Applies pending database migrations from a release package (no pnpm and no Prisma CLI needed).
# Usage (from the release root): ./migrate.sh [status]
# DATABASE_URL is read from the environment or from .env in the release root. NODE_BIN selects
# the Node.js binary (default: node on PATH).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
NODE_BIN="${NODE_BIN:-node}"
cd "$ROOT/api"
exec "$NODE_BIN" dist/cli/migrate.js "${1:-deploy}"
