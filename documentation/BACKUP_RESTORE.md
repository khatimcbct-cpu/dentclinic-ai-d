# Backup and restore

A clinic's data is its **MySQL database** plus the **`STORAGE_DIR`** folder (files; documents in later
phases). Also keep the **`.env`** file, especially `APP_ENCRYPTION_KEY`, in a separate safe place: values encrypted
with the key are unreadable without it.

## From the application (recommended, no terminal)

*Administration › Sauvegardes* (`system.backup`; restore: `system.restore`, Super Administrator by default).

- **Create**: a consistent snapshot of the whole database (one transaction), written as SQL compressed with gzip
  (`dentclinic-manual-YYYYMMDD-HHMMSS.sql.gz`) in `storage/backups/` (mode 600). The file ends with the line
  `-- DentClinic dump complete`; a file without it is refused.
- **Automatic**: every night (first run after 01:00, Africa/Algiers) by the application or by the cron task
  (`cpanel/app/task.cjs`); the 7 latest are kept. Can be switched off on the page. Updates keep their own
  `pre-update` backups (3 latest), restores their `pre-restore` safety backups (3 latest).
- **Download**: after typing your password. Keep copies off the server, encrypted (USB drive, encrypted disk).
- **Restore**: password + confirmation. The application goes into maintenance, takes a safety backup, replaces
  every table with the backup's content, re-applies the migrations of the running version, then leaves
  maintenance. If the restore fails, the safety backup is put back. A backup made by a newer version is refused.
- **phpMyAdmin**: the `.sql.gz` file can also be imported with phpMyAdmin → Import, into an empty database.

## Automated backups (`infrastructure/backup/backup.sh`)

```bash
infrastructure/backup/backup.sh /path/to/.env
```

What the script does:

- Takes a consistent `mysqldump --single-transaction` (utf8mb4, routines and triggers) without locking the clinic out.
- Archives `STORAGE_DIR`.
- Writes `BACKUP_DIR/dentclinic-YYYYMMDD-HHMMSS.tar.gz` plus a `.sha256` checksum.
- Encrypts the archive with GPG when `BACKUP_GPG_RECIPIENT` is set. **Recommended**: backups contain health data.
- Deletes archives older than `BACKUP_RETENTION_DAYS` (default 30).
- Passes the database credentials through a temporary option file (mode 600), never on the command line.

Schedule it daily:

- **VPS** (`crontab -e` as the `dentclinic` user): `30 2 * * * /opt/dentclinic/infrastructure/backup/backup.sh /opt/dentclinic/.env >> /opt/dentclinic/backups/backup.log 2>&1`
- **cPanel** → *Cron Jobs*: the same command with your home paths.

**Copy backups off the server** (rsync to another machine, an encrypted external drive, or object storage). A backup
kept only on the same server does not protect against server loss.

Suggested policy: daily backups kept 30 days, a weekly copy kept 3 months, a monthly copy kept 1 year, at least one copy off-site.

### GPG encryption

```bash
gpg --full-generate-key                      # on an administrator's machine, not the server
gpg --export --armor you@clinic.dz > clinic-backup.pub
# on the server:
gpg --import clinic-backup.pub && gpg --edit-key you@clinic.dz trust   # set trust, then quit
echo 'BACKUP_GPG_RECIPIENT=you@clinic.dz' >> .env
```

Keep the private key off the server. It is needed to restore.

## Restore (`infrastructure/backup/restore.sh`)

1. Stop the API (`systemctl stop dentclinic-api`, or stop the application in cPanel).
2. Run:

   ```bash
   infrastructure/backup/restore.sh backups/dentclinic-20261205-023000.tar.gz[.gpg] /path/to/.env
   ```

   The script verifies the checksum, decrypts if needed, asks you to type `RESTORE`, loads the dump into the
   database named in `DATABASE_URL`, and restores `STORAGE_DIR`. The previous folder is kept as `storage.before-restore-<time>`.
3. If the backup comes from an older version, run `pnpm db:migrate` (or `./migrate.sh` in a release package).
4. Start the API, log in, and check the dashboard and audit log.

To restore onto a new server, install the same or a newer version first (see INSTALLATION.md), create an empty database,
restore the original `.env` (same `APP_ENCRYPTION_KEY`), then run the restore script. **Do not** run the setup wizard: the
restored data already contains the clinic and its accounts.

## Test your backups

Restore into a separate test database at least every quarter (point a copy of `.env` at e.g. `dentclinic_restore_test`). An
untested backup should be considered missing.

## Manual alternative

```bash
mysqldump --single-transaction --default-character-set=utf8mb4 -u USER -p DBNAME > dentclinic.sql
tar -czf storage.tar.gz storage
```

cPanel's *Backup* feature (full or database backups) can also be used, but keep an independent copy as well.
