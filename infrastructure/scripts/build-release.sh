#!/usr/bin/env bash
# Builds a self-contained release package that runs without pnpm or build tools on the server
# (shared cPanel hosting or a VPS). Run on Linux x86_64 with Node.js >= 22.12 and pnpm.
#
#   infrastructure/scripts/build-release.sh
#   → release/dentclinic-<version>/  and  release/dentclinic-<version>.tar.gz
#
# Layout:
#   api/        NestJS API: dist + flat production node_modules
#   web/        Next.js standalone server (apps/web/server.js) + static assets
#   cpanel/     cpanel/app/app.cjs: launcher (single application serving web + API, also the VPS
#               service), which starts cpanel/server.cjs of the current version (see UPDATES.md);
#               or cpanel/api/app.cjs + cpanel/web/app.cjs (two applications)
#   license.json  licence server address and public key (empty: licensing off). Filled from
#               LICENSE_SERVER_URL / LICENSE_PUBLIC_KEY when they are set while building.
#   api/migrations  SQL migrations, applied by migrate.sh (api/dist/cli/migrate.js)
#   infrastructure/  backup, restore, Nginx and systemd files
#   install.sh  guided installer (writes .env, runs migrations, prints the cPanel values)
#   migrate.sh  .env.example  LISEZ-MOI-CPANEL.txt
#
# NOTE: API_INTERNAL_URL is baked into the web build. Export it before running this script if
# the API will not listen on http://127.0.0.1:4000 (e.g. on cPanel, where Passenger assigns ports).
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO="$(pwd)"
VERSION="$(node -p "require('./package.json').version")"
OUT="$REPO/release/dentclinic-$VERSION"

pnpm install --frozen-lockfile
pnpm build

rm -rf "$OUT" && mkdir -p "$OUT"

echo "→ api"
pnpm --filter @dentclinic/api deploy --prod --legacy --config.node-linker=hoisted "$OUT/api"
rm -rf "$OUT/api/src" "$OUT/api/test" "$OUT/api"/tsconfig*.json "$OUT/api"/vitest.config*.ts "$OUT/api/nest-cli.json"

echo "→ web"
# -a keeps the relative pnpm symlinks Next.js traced: upload the .tar.gz and extract it on the
# server (cPanel File Manager → Extract, or tar -xzf); do not upload the unpacked folder over FTP.
cp -a apps/web/.next/standalone "$OUT/web"
mkdir -p "$OUT/web/apps/web/.next"
cp -r apps/web/.next/static "$OUT/web/apps/web/.next/static"
cp -r apps/web/public "$OUT/web/apps/web/public"

echo "→ migrations"
# Applied by api/dist/cli/migrate.js (same _prisma_migrations table and checksums as the Prisma CLI,
# which is not shipped: it and its engines weigh ~370 MB).
cp -r packages/database/prisma/migrations "$OUT/api/migrations"
rm -f "$OUT/api/migrations/migration_lock.toml"

echo "→ prune"
# Only the MySQL query compiler is used (see packages/database/generated/prisma/internal/class.ts).
find "$OUT/api/node_modules/@prisma/client/runtime" -maxdepth 1 -type f \
  \( -name 'query_compiler_*' -o -name 'wasm-compiler-edge*' \) ! -name 'query_compiler_fast_bg.mysql.*' -delete
# Type definitions and the TypeScript compiler are not needed at run time; neither are source maps.
rm -rf "$OUT/api/node_modules/typescript" "$OUT/api/node_modules/@types"
find "$OUT/api" "$OUT/web" -name '*.map' -type f -delete
# cPanel and VPS hosts use glibc: drop the musl (Alpine) build of sharp's libvips.
rm -rf "$OUT/web/node_modules/.pnpm/"@img+sharp-libvips-linuxmusl-* "$OUT/web/node_modules/.pnpm/"@img+sharp-linuxmusl-*

mkdir -p "$OUT/cpanel/app" "$OUT/cpanel/api" "$OUT/cpanel/web" "$OUT/infrastructure"
# cpanel/app: single application (recommended); cpanel/api + cpanel/web: two-application layout.
cp infrastructure/cpanel/app.cjs "$OUT/cpanel/app/app.cjs"
cp infrastructure/cpanel/server.cjs "$OUT/cpanel/server.cjs"
cp infrastructure/cpanel/task.cjs "$OUT/cpanel/app/task.cjs"
cp infrastructure/cpanel/api-app.cjs "$OUT/cpanel/api/app.cjs"
cp infrastructure/cpanel/web-app.cjs "$OUT/cpanel/web/app.cjs"
cp -r infrastructure/backup infrastructure/vps "$OUT/infrastructure/"
cp infrastructure/scripts/migrate.sh "$OUT/migrate.sh"
cp infrastructure/scripts/install.sh "$OUT/install.sh"
cp infrastructure/cpanel/LISEZ-MOI-CPANEL.txt "$OUT/LISEZ-MOI-CPANEL.txt"
cp infrastructure/cpanel/config.env "$OUT/config.env"
chmod +x "$OUT/migrate.sh" "$OUT/install.sh"
cp .env.example "$OUT/.env.example"
cp README.md CHANGELOG.md "$OUT/"
LICENSE_SERVER_URL="${LICENSE_SERVER_URL:-}" LICENSE_PUBLIC_KEY="${LICENSE_PUBLIC_KEY:-}" node -e '
  const f = { serverUrl: process.env.LICENSE_SERVER_URL, publicKey: process.env.LICENSE_PUBLIC_KEY };
  if (!f.serverUrl !== !f.publicKey) { console.error("Set both LICENSE_SERVER_URL and LICENSE_PUBLIC_KEY, or neither"); process.exit(1); }
  require("fs").writeFileSync(process.argv[1], JSON.stringify(f, null, 2) + "\n");' "$OUT/license.json"

tar -C "$REPO/release" -cf - "dentclinic-$VERSION" | gzip -9 > "$REPO/release/dentclinic-$VERSION.tar.gz"
( cd "$REPO/release" && sha256sum "dentclinic-$VERSION.tar.gz" > "dentclinic-$VERSION.tar.gz.sha256" )
echo "Release ready: release/dentclinic-$VERSION.tar.gz"
echo "  licence server: ${LICENSE_SERVER_URL:-(none: licensing off in license.json)}"
