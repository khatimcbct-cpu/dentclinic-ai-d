#!/usr/bin/env bash
# Applies pending database migrations from a release package (no pnpm needed).
# Usage (from the release root): ./migrate.sh [status]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
if [[ -z "${DATABASE_URL:-}" && -f "$ROOT/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ROOT/.env" | head -1 | cut -d= -f2- | sed 's/^"//;s/"$//')"
fi
: "${DATABASE_URL:?DATABASE_URL is not set (export it or create .env in the release root)}"
export DATABASE_URL
cd "$ROOT/migrator"
if [[ "${1:-deploy}" == "status" ]]; then exec node node_modules/prisma/build/index.js migrate status; fi
exec node node_modules/prisma/build/index.js migrate deploy
