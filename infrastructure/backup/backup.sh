#!/usr/bin/env bash
# DentClinic AI DZ — backup of the clinic database and uploaded files.
#
# Usage: backup.sh [/path/to/.env]
# Environment (or .env): DATABASE_URL, STORAGE_DIR, BACKUP_DIR (default ./backups),
#   BACKUP_RETENTION_DAYS (default 30), BACKUP_GPG_RECIPIENT (optional: encrypt archives).
# Schedule daily with cron, e.g.: 30 2 * * * /opt/dentclinic/infrastructure/backup/backup.sh /opt/dentclinic/.env
set -euo pipefail
umask 077

ENV_FILE="${1:-$(dirname "$0")/../../.env}"
if [[ -f "$ENV_FILE" ]]; then set -a; # shellcheck disable=SC1090
  source <(grep -E '^(DATABASE_URL|STORAGE_DIR|BACKUP_DIR|BACKUP_RETENTION_DAYS|BACKUP_GPG_RECIPIENT)=' "$ENV_FILE" | sed 's/"//g'); set +a; fi

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
RETENTION="${BACKUP_RETENTION_DAYS:-30}"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Parse mysql://user:pass@host:port/db
proto_removed="${DATABASE_URL#*://}"; creds="${proto_removed%@*}"; hostpart="${proto_removed##*@}"
DB_USER="$(printf '%b' "${creds%%:*}")"; DB_PASS="$(printf '%b' "${creds#*:}")"
hostport="${hostpart%%/*}"; DB_NAME="${hostpart#*/}"; DB_NAME="${DB_NAME%%\?*}"
DB_HOST="${hostport%%:*}"; DB_PORT="${hostport##*:}"; [[ "$DB_PORT" == "$hostport" ]] && DB_PORT=3306

# Credentials go through a temporary option file, never the command line (visible in `ps`).
cat > "$WORK/my.cnf" <<CNF
[client]
user=$DB_USER
password=$DB_PASS
host=$DB_HOST
port=$DB_PORT
CNF

mkdir -p "$BACKUP_DIR"
echo "Dumping database $DB_NAME…"
mysqldump --defaults-extra-file="$WORK/my.cnf" --single-transaction --routines --triggers \
  --set-gtid-purged=OFF --default-character-set=utf8mb4 --no-tablespaces "$DB_NAME" > "$WORK/database.sql"

echo "Archiving files…"
if [[ -d "$STORAGE_DIR" ]]; then tar -C "$(dirname "$STORAGE_DIR")" -cf "$WORK/storage.tar" "$(basename "$STORAGE_DIR")"; fi
printf 'created=%s\ndatabase=%s\n' "$STAMP" "$DB_NAME" > "$WORK/MANIFEST"

ARCHIVE="$BACKUP_DIR/dentclinic-$STAMP.tar.gz"
tar -C "$WORK" -czf "$ARCHIVE" database.sql MANIFEST $( [[ -f "$WORK/storage.tar" ]] && echo storage.tar )
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"

if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$ARCHIVE.gpg" "$ARCHIVE"
  rm -f "$ARCHIVE"; sha256sum "$ARCHIVE.gpg" > "$ARCHIVE.sha256"; ARCHIVE="$ARCHIVE.gpg"
fi

find "$BACKUP_DIR" -name 'dentclinic-*.tar.gz*' -mtime +"$RETENTION" -delete
echo "Backup written: $ARCHIVE"
