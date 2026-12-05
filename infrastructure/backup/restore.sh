#!/usr/bin/env bash
# DentClinic AI DZ — restore a backup created by backup.sh.
# Usage: restore.sh <archive.tar.gz[.gpg]> [/path/to/.env]
# Stop the API before restoring. The target database is overwritten.
set -euo pipefail
umask 077
ARCHIVE="${1:?usage: restore.sh <archive> [env-file]}"
ENV_FILE="${2:-$(dirname "$0")/../../.env}"
if [[ -f "$ENV_FILE" ]]; then set -a; # shellcheck disable=SC1090
  source <(grep -E '^(DATABASE_URL|STORAGE_DIR)=' "$ENV_FILE" | sed 's/"//g'); set +a; fi
: "${DATABASE_URL:?DATABASE_URL is required}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT

if [[ -f "$ARCHIVE.sha256" ]]; then (cd "$(dirname "$ARCHIVE")" && sha256sum -c "$(basename "$ARCHIVE").sha256"); fi
SRC="$ARCHIVE"
if [[ "$ARCHIVE" == *.gpg ]]; then gpg --batch --decrypt --output "$WORK/archive.tar.gz" "$ARCHIVE"; SRC="$WORK/archive.tar.gz"; fi
tar -C "$WORK" -xzf "$SRC"

proto_removed="${DATABASE_URL#*://}"; creds="${proto_removed%@*}"; hostpart="${proto_removed##*@}"
hostport="${hostpart%%/*}"; DB_NAME="${hostpart#*/}"; DB_NAME="${DB_NAME%%\?*}"
DB_PORT="${hostport##*:}"; [[ "$DB_PORT" == "$hostport" ]] && DB_PORT=3306
cat > "$WORK/my.cnf" <<CNF
[client]
user=$(printf '%b' "${creds%%:*}")
password=$(printf '%b' "${creds#*:}")
host=${hostport%%:*}
port=$DB_PORT
CNF

read -r -p "Overwrite database '$DB_NAME' and '$STORAGE_DIR' with $(grep created "$WORK/MANIFEST")? Type RESTORE: " answer
[[ "$answer" == "RESTORE" ]] || { echo "Aborted."; exit 1; }

mysql --defaults-extra-file="$WORK/my.cnf" --default-character-set=utf8mb4 "$DB_NAME" < "$WORK/database.sql"
if [[ -f "$WORK/storage.tar" ]]; then
  [[ -d "$STORAGE_DIR" ]] && mv "$STORAGE_DIR" "$STORAGE_DIR.before-restore-$(date +%s)"
  tar -C "$(dirname "$STORAGE_DIR")" -xf "$WORK/storage.tar"
fi
echo "Restore complete. Run 'pnpm db:migrate' if the backup predates the installed version, then start the API."
