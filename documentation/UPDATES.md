# Updates

Each clinic runs its own installation. New versions are published by the software provider on the
licence server ([LICENSE_SERVER.md](LICENSE_SERVER.md)) and installed from the application
(*Administration › Licence et mises à jour*), without a terminal, or manually.

## In-app update

Available on installations made from a release package (cPanel or VPS) whose `license.json` is
filled in. Requires the `system.update` permission (Super Administrator only by default) and the
user's password.

| Step | What happens | If it fails |
|---|---|---|
| Offer | At each licence check (12 h, or *Vérifier maintenant*) the licence server returns the latest published version and its **manifest** (version, SHA-256, size, notes) **signed with Ed25519**. The installation verifies the signature with the public key of `license.json`; an unsigned or tampered offer is ignored. | Nothing shown. |
| Eligibility | Lifetime licences receive the versions published before `maintenanceUntil` (*Mises à jour incluses jusqu'au*); subscriptions receive updates while active. A read-only installation cannot update. A version that already failed on this installation is not offered again. | Button hidden, reason shown. |
| Download | The package is downloaded from the licence server with the licence key, in the background; size and SHA-256 must match the signed manifest. | `failed`, running version untouched. |
| Verification | Extracted to `versions/<x.y.z>/` (only the package's own folder; absolute paths and `..` refused). Required files and version checked. **Migrations checked against the database**: a migration applied here but absent from the package (downgrade), a modified migration or a failed one stops the update. | `failed`, nothing changed. |
| Backup | Maintenance mode (changes refused with a clear message, reading still possible), then a full database backup `dentclinic-pre-update-…`. | `failed`, maintenance lifted. |
| Switch | `current-version` is switched atomically to the new version; the application restarts (Passenger `restart.txt` + exit; systemd `Restart=always`). | — |
| First start | The launcher (`cpanel/app/app.cjs`) starts the new version, which applies its migrations. Once ready: `completed`, audit entry, old versions cleaned up (current and previous kept). | See rollback. |

### Automatic rollback

If the new version cannot start — an error (for example a migration that fails), three crashed
start attempts, or not ready within five minutes — the launcher switches `current-version` back and
restarts. The previous version then checks the database: if the new version changed it (migration
applied or failed half-way), it **restores the pre-update backup** (maintenance mode was on, so no
data was entered meanwhile), then records `rolled_back` in the history and the audit log.

This was tested end to end with packaged installations: 1.0.0 → 1.0.1 (new migration, data kept),
then a deliberately broken 1.0.2 (one valid and one failing migration) → automatic return to 1.0.1
with the database restored.

### Files

```
<installation>/
  config.env  license.json          configuration (never replaced by updates)
  storage/                          uploads, backups, logs, update/state.json + history.json
  cpanel/app/app.cjs                launcher (revision number inside; replaced only by a newer one)
  current-version                   absent until the first in-app update
  versions/<x.y.z>/                 installed versions (api/, web/, cpanel/server.cjs)
  api/ web/ cpanel/server.cjs       the version unpacked at installation (used while current-version is absent)
```

## Manual update (no licence server, or from 0.x)

Installations from versions before 1.0.0 have an older startup file and must be updated manually
once; so must installations whose `license.json` is empty. With the File Manager only:

1. *Sauvegardes › Créer une sauvegarde* (0.x: cPanel *Backup* or phpMyAdmin → Export), then download it.
2. Upload `dentclinic-X.Y.Z.tar.gz` **next to** the installation folder (e.g. in the home folder,
   not inside `dentclinic/`) and *Extract*: this creates `dentclinic-X.Y.Z/`.
3. Copy from `dentclinic/` into `dentclinic-X.Y.Z/`, replacing the files of the package:
   `config.env`, the `storage/` folder, and `license.json` if yours is filled in.
   (The package's `config.env` is an empty template: never extract a package over an installation.)
4. Rename `dentclinic` → `dentclinic-old`, then `dentclinic-X.Y.Z` → `dentclinic`.
5. *Setup Node.js App › Restart*. Migrations are applied at start-up. Delete `dentclinic-old` once
   everything works.

If the new version does not start, rename the folders back, restart, and restore the backup.

## Provider: publishing a version

1. `infrastructure/scripts/build-release.sh` → `release/dentclinic-X.Y.Z.tar.gz` and `.sha256`.
2. Upload both to the licence server's `storage/releases/`, then *Versions › Publier*.
   See [LICENSE_SERVER.md](LICENSE_SERVER.md).
