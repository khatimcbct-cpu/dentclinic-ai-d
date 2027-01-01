#!/usr/bin/env bash
# Builds the licence server package (provider side), runnable without pnpm or build tools.
#
#   infrastructure/scripts/build-license-server.sh
#   → release/dentclinic-license-server-<version>.tar.gz
#
# Layout: dist/ (compiled server + Prisma client), node_modules/ (production), migrations/
# (applied at start-up), public/ (admin page), cpanel/app.cjs (Passenger startup file),
# config.env, LISEZ-MOI.txt. storage/ is created at first start (signing key, releases).
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO="$(pwd)"
VERSION="$(node -p "require('./apps/license-server/package.json').version")"
NAME="dentclinic-license-server-$VERSION"
OUT="$REPO/release/$NAME"

pnpm --filter @dentclinic/shared --filter @dentclinic/database build
pnpm --filter @dentclinic/license-server build

rm -rf "$OUT" && mkdir -p "$OUT"
pnpm --filter @dentclinic/license-server deploy --prod --legacy --config.node-linker=hoisted "$OUT"
rm -rf "$OUT/src" "$OUT/test" "$OUT/prisma" "$OUT/generated" "$OUT/storage" "$OUT"/tsconfig*.json \
  "$OUT"/vitest.config*.ts "$OUT/prisma.config.ts" "$OUT/README.md"
rm -rf "$OUT/dist" && cp -r apps/license-server/dist "$OUT/dist"
cp -r apps/license-server/public "$OUT/public"
cp -r apps/license-server/prisma/migrations "$OUT/migrations"
rm -f "$OUT/migrations/migration_lock.toml"
find "$OUT/node_modules/@prisma/client/runtime" -maxdepth 1 -type f \
  \( -name 'query_compiler_*' -o -name 'wasm-compiler-edge*' \) ! -name 'query_compiler_fast_bg.mysql.*' -delete
rm -rf "$OUT/node_modules/typescript" "$OUT/node_modules/@types"
node infrastructure/scripts/prune-unreachable.cjs "$OUT" prisma
find "$OUT" -name '*.map' -type f -delete
mkdir -p "$OUT/cpanel"
cp infrastructure/license-server/app.cjs "$OUT/cpanel/app.cjs"
cp infrastructure/license-server/config.env "$OUT/config.env"
cp infrastructure/license-server/LISEZ-MOI.txt "$OUT/LISEZ-MOI.txt"

tar -C "$REPO/release" -cf - "$NAME" | gzip -9 > "$REPO/release/$NAME.tar.gz"
( cd "$REPO/release" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256" )
echo "Licence server package ready: release/$NAME.tar.gz"
