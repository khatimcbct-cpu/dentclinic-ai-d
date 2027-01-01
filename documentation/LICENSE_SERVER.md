# Licensing and the licence server

The licence server (`apps/license-server`) is a separate application **operated by the software
provider**, with its own database. It manages clinics, licence keys, installations, software
versions and update packages. **It never receives patient records, medical data, documents or any
identifiable health information**: an installation sends only its licence key, installation ID,
software version, domain name and technical status (licence mode, Node.js version, platform,
uptime). This is enforced by the request schema (`licenseCheckRequestSchema`) and tested.

## Commercial model

| Licence | Behaviour |
|---|---|
| **Lifetime** (`LIFETIME`) | Never expires. Includes the updates published until *maintenance until* (optional annual maintenance: extend this date each year). |
| **Subscription** (`SUBSCRIPTION`) | Valid until its end date; updates included while active. |
| **Options** | `whatsapp`, `ai` (AI receptionist packages), `telephony`, `marketing` (paid integrations), enabled per licence. |
| **Limits** | Active users, active branches (optional), number of installations per key (default 1). |

## How an installation is licensed

* `license.json` at the installation root holds the server address and its **public key**
  (Ed25519). Empty: licensing is off and every feature is available (development, or clinics
  sold without licensing).
* **Trial**: 30 days with every option, from the first start.
* **Activation**: *Administration › Licence et mises à jour* — the key (`DCL-XXXX-XXXX-XXXX-XXXX`) is
  checked by the server, then stored **encrypted** (AES-256-GCM with `APP_ENCRYPTION_KEY`). The
  server stores only a SHA-256 hash of the key; the key is shown once, at creation.
* **Signed token**: the server returns a token signed with its private key (licence, options,
  limits, expiry). The installation verifies it offline; a forged or altered token is ignored.
* **Checks**: 30 s after start, then every 12 hours, and on demand.
* **Offline grace period**: a failed connection never blocks the clinic. The token stays valid
  `LICENSE_GRACE_DAYS` (30 by default) after the last successful check; the page shows the date.
* **Read-only mode**, never a lock-out: after the trial, when the licence is revoked, suspended or
  expired, when the installation was deactivated, or offline for too long. Records stay readable,
  printable and exportable (CSV), sign-in, password change, backups and the licence page keep
  working; every other change is refused with a clear message. A valid check lifts it at once.
* **Options not included** are hidden in the menu and refused by the API (`errors.licenseFeature`);
  automatic WhatsApp reminders and AI replies stop. **Limits** are checked when creating or
  reactivating users and branches.

## Installation (provider)

Package: `infrastructure/scripts/build-license-server.sh` → `release/dentclinic-license-server-X.Y.Z.tar.gz`
(about 8 MB). Step by step for cPanel without terminal: `LISEZ-MOI.txt` in the package. In short:

1. A subdomain with HTTPS (e.g. `licences.example.dz`), a MySQL database and user.
2. Extract the package outside `public_html`, fill `config.env` (`PUBLIC_URL`, `DB_*`).
3. *Setup Node.js App*: application root `<package>/cpanel`, startup file `app.cjs`.
4. Open the address: create the administrator account with the code in `storage/setup-token.txt`.

On a VPS: `node dist/src/main.js` behind Nginx (HTTPS), `LICENSE_PORT` / `LICENSE_HOST`, as a
systemd service like `infrastructure/vps/dentclinic.service`.

At first start the **signing key** is generated in `storage/signing-key.pem` (mode 600). Back it
up with the database: if it is lost, every installation must receive a new `license.json`.

## Daily use

* **Tableau de bord**: counts, latest version, and the `license.json` content to put in the clinic
  package (`LICENSE_SERVER_URL=… LICENSE_PUBLIC_KEY=… infrastructure/scripts/build-release.sh`
  fills it automatically) or to send to a clinic.
* **Cliniques**: name, contact, wilaya, notes.
* **Licences**: create (the key is displayed once), edit plan, options, limits, dates; suspend
  (reversible), revoke (final); regenerate the key (the old one stops working).
* **Installations**: each installation ID seen with its domain, version, last contact; deactivate
  one (it goes read-only at its next check, and frees a place for the key).
* **Versions**: upload `dentclinic-X.Y.Z.tar.gz` (+ `.sha256`) to `storage/releases/`, then
  *Publier*: the server computes the SHA-256, checks it against the `.sha256` file and signs the
  manifest. *Retirer* hides a version. See [UPDATES.md](UPDATES.md).
* **Journal**: every administrative action.

## Security

* Administrators: Argon2id passwords (12 characters minimum), session cookie `HttpOnly`,
  `SameSite=Strict`, `Secure` in production, 8-hour sessions stored hashed; state-changing
  requests need the `X-Requested-With: dcl-admin` header and the same origin; login rate limit and
  constant-time answers; one-time setup code.
* Public endpoints (`/api/v1/licenses/check`, `/api/v1/releases/:version/package`) are rate
  limited; a package is served only to an active licence, a known and active installation, and
  an eligible version.
* Strict Content Security Policy for the admin page (no inline script), Helmet headers, 64 KB
  JSON body limit.
* The database holds clinic contacts (provider's customers), key hashes, installation technical
  data and audit entries; no health data.

## API

| Method | Path | Use |
|---|---|---|
| GET | `/api/v1/health` | status and version |
| POST | `/api/v1/licenses/check` | `{licenseKey, installationId, version, host, status}` → `{token, update}`; refusals: `license_not_found`, `revoked`, `suspended`, `expired`, `installation_deactivated`, `installation_limit` |
| GET | `/api/v1/releases/:version/package` | headers `X-License-Key`, `X-Installation-Id` |
| * | `/api/v1/admin/*` | administration (session) |

Environment variables: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md#licence-server).
