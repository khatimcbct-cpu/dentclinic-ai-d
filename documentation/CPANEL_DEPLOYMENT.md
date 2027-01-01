# cPanel deployment (shared hosting)

The platform runs on cPanel hosting that provides **Setup Node.js App** (Phusion Passenger, often with
CloudLinux Node.js Selector) and MySQL. Shared hosts usually do not have the memory to build Next.js, so
you **build a release package on another machine** and upload it.

## Requirements

- cPanel with *Setup Node.js App* and **Node.js 22.12 or newer**. Older versions will not run the API.
- MySQL 8 / MariaDB 10.6+ database.
- An SSL certificate for the domain (AutoSSL or Let's Encrypt). HTTPS is mandatory because `COOKIE_SECURE=true`.
- Terminal or SSH access is strongly recommended (for migrations and the setup token). Without it, see *No terminal access* below.
- A build machine running **Linux x86_64** with Node.js 22.12+ and pnpm, such as a PC with WSL2, a CI runner or a VPS. Prisma's migration engine is platform-specific.

## 1. Plan the layout

| Item | Example |
|---|---|
| Domain | `clinic.example.dz` |
| Install folder (outside `public_html`) | `/home/cpuser/dentclinic` |
| Web app | Application URL `clinic.example.dz/`. Application root `dentclinic/cpanel/web` |
| API app | Application URL `clinic.example.dz/api`. Application root `dentclinic/cpanel/api` |

Both applications run on the same domain, so the browser stays on one origin. Apache/Passenger sends
`/api/...` to the API application and everything else to the web application.

## 2. Build the release (on the build machine)

```bash
git clone <repository> dentclinic-ai-dz && cd dentclinic-ai-dz
infrastructure/scripts/build-release.sh
```

The script produces `release/dentclinic-<version>.tar.gz` (about 25 MB), containing `api/` (with `api/migrations/`), `web/`, `cpanel/`,
`config.env`, `install.sh`, `migrate.sh`, `LISEZ-MOI-CPANEL.txt`, `.env.example` and `infrastructure/`. It needs no pnpm and no build step on the server.

## 3. Create the database

Under *MySQL® Databases*, create the database (cPanel adds the prefix, e.g. `cpuser_dentclinic`) and a user
with a long random password, then add the user to the database with **All Privileges**.

## 4. Upload and extract

Upload the `.tar.gz` to `/home/cpuser/` with *File Manager* and use **Extract**, or run
`tar -xzf dentclinic-<version>.tar.gz` in the terminal. Rename the folder to `dentclinic`.

> **Upload the archive, not the unpacked folder.** The web server relies on symbolic links that FTP
> uploads and zip files do not preserve.

## 5–6. Configure without a terminal (simplest)

Edit `dentclinic/config.env` in *File Manager* (right-click › Edit) and fill `APP_URL`, `DB_NAME`, `DB_USER` and
`DB_PASSWORD`, then go straight to step 7. On start-up, a release package then:

- reads `config.env` with a forgiving parser. `#`, `$` and spaces in a value are kept, so the password needs
  no quoting or URL-encoding. The API sets the file's mode to 600;
- defaults `NODE_ENV=production`, `COOKIE_SECURE=true` and `STORAGE_DIR=<install>/storage`, and builds
  `DATABASE_URL` from the `DB_*` values;
- generates `APP_ENCRYPTION_KEY` once into `storage/encryption.key` (mode 600) when none is configured.
  **Download a copy of that file**: without it, saved WhatsApp/OpenAI credentials cannot be decrypted;
- applies pending migrations before listening. It uses the `prisma_migrate` advisory lock, so processes that
  start together wait for each other. Set `AUTO_MIGRATE=false` to run `./migrate.sh` by hand instead;
- refuses to start with a clear message (in `cpanel/api/stderr.log`) while a required `config.env` line is
  empty.

Values in `.env` or in the application's environment variables take precedence over `config.env`.

## 5–6. Guided installer (with terminal)

In the cPanel *Terminal*:

```bash
cd ~/dentclinic && bash install.sh
```

The script finds a Node.js 22.12+ binary (cPanel's `/opt/alt/alt-nodejs*`, `/opt/cpanel/ea-nodejs*` or
`~/nodevenv`), asks for the domain and the MySQL database, user and password, and generates
`APP_ENCRYPTION_KEY`. It writes `.env` with mode 600, URL-encoding the credentials, and creates `storage/`
with mode 700. It then applies the migrations and prints the exact *Setup Node.js App* values and the cron
line for steps 7–9. If run again, it keeps the existing `.env` unless you choose to replace it, and backs
up the old file when you do. `LISEZ-MOI-CPANEL.txt` in the package is a short French guide.

To configure by hand instead, follow steps 5 and 6.

## 5. Configure `.env`

Copy `dentclinic/.env.example` to `dentclinic/.env` and set:

```ini
NODE_ENV=production
DATABASE_URL="mysql://cpuser_dentclinic:PASSWORD@localhost:3306/cpuser_dentclinic"
DATABASE_POOL_SIZE=5
APP_URL=https://clinic.example.dz
APP_ENCRYPTION_KEY=<32 random bytes, base64>
COOKIE_SECURE=true
STORAGE_DIR=/home/cpuser/dentclinic/storage
TRUST_PROXY=1
SWAGGER_ENABLED=false
```

Set the file permissions to `600`. Variables can also be entered in each application's *Environment variables*
section, and those take precedence over `.env`.

## 6. Run migrations

```bash
cd ~/dentclinic && ./migrate.sh          # then ./migrate.sh status → "Database schema is up to date!"
```

Use the Node.js binary of the version selected in cPanel. The *Setup Node.js App* page shows the command
to enter its environment (`source /home/cpuser/nodevenv/.../activate`).

## 7. Create the Node.js application (single application, recommended)

In *Setup Node.js App → Create Application*, create **one** application:

| Field | Value |
|---|---|
| Node.js version | 22.x (≥ 22.12) |
| Application mode | Production |
| Application root | `dentclinic/cpanel/app` |
| Application URL | `clinic.example.dz` / *(empty)* |
| Application startup file | `app.cjs` |

`cpanel/app/app.cjs` runs one HTTP server. It sends `/api/*` to the NestJS API (`api/dist/handler.js`,
mounted without a port) and everything else to Next.js (as a request handler). The hosting's routing between
two applications is not involved. Some hosts route `/api` to the root application, and the API then never
receives requests: the site shows « Une erreur inattendue est survenue » and `/api/v1/health` answers
`Internal Server Error`. The server listens immediately and shows a "starting" page until both parts are
ready. If the API cannot start, `/api/v1/health` returns `503` with a plain-French hint (incomplete
`config.env`, MySQL access denied, unknown database, unreachable host) instead of the raw error, which goes
to `stderr.log`.

## 7b. Alternative: two Node.js applications

In *Setup Node.js App → Create Application*:

| Field | API | Web |
|---|---|---|
| Node.js version | 22.x (≥ 22.12) | same |
| Application mode | Production | Production |
| Application root | `dentclinic/cpanel/api` | `dentclinic/cpanel/web` |
| Application URL | `clinic.example.dz` / `api` | `clinic.example.dz` / *(empty)* |
| Application startup file | `app.cjs` | `app.cjs` |

Do **not** click *Run NPM Install*: dependencies are already included. The startup files sit in their own
folders because CloudLinux refuses application roots that contain `node_modules`.

Start (or restart) both applications.

## 8. Verify routing (two-application layout)

```bash
curl https://clinic.example.dz/api/v1/health     # {"status":"ok","database":"up",...}
```

If this returns a 404 from the API (`"code":"errors.notFound"`), your host strips the `/api` prefix
before passing requests to the application. In that case, use the alternative layout:

- Create the API application on a subdomain instead (e.g. `api-internal.clinic.example.dz`, Application URL root).
- Rebuild the release with `API_INTERNAL_URL=https://api-internal.clinic.example.dz infrastructure/scripts/build-release.sh`. The web application then proxies `/api/*` to it, so the browser still uses a single origin.
- Raise `TRUST_PROXY` (typically to `3`) so the API sees the real client IP. Check the IP column in *Journal d'audit* after logging in.

## 9. First-run setup

The API writes the one-time token to `~/dentclinic/storage/setup-token.txt`, and it also appears in the
application log (`stderr.log` in the application root, or *Passenger log*). Open
`https://clinic.example.dz/setup`, enter the token, and complete the wizard. Alternatively, in the
terminal: `cd ~/dentclinic/api && node dist/cli/setup-admin.js`.

Delete `setup-token.txt` afterwards.

## WhatsApp (optional)

1. In *Administration › WhatsApp*, enter the Meta credentials, save, and use *Tester la connexion*.
2. In Meta for Developers › WhatsApp › Configuration, set the callback URL
   `https://clinic.example.dz/api/v1/webhooks/whatsapp` and the verify token shown on the page, then subscribe to
   the `messages` field. The site must use HTTPS.
3. **Passenger stops idle applications**, which also stops the in-process sender. Add a cron job so that
   reminders and queued messages go out even when nobody uses the application:

   ```
   */5 * * * * cd /home/cpuser/dentclinic/api && /opt/alt/alt-nodejs22/root/usr/bin/node dist/cli/messaging-run.js >> /home/cpuser/dentclinic/storage/messaging.log 2>&1
   ```

   Adjust the Node.js path to your host (shown in *Setup Node.js App*). Incoming webhook calls wake the API up by
   themselves. Running both the cron job and the in-process worker is safe.

The same cron job also runs the **automatic follow-ups** and sends **campaign** messages (Phase 5). Without it,
on a host that stops idle applications, they only run while someone uses the application.

For the PBX integration, see [TELEPHONY.md](TELEPHONY.md).

## No terminal access

Use `config.env` (section 5–6 above): migrations and the encryption key are then handled at start-up, and
the setup token is in `storage/setup-token.txt`, readable in File Manager. It stays the same across restarts
until setup is completed. For the WhatsApp cron job, prefix the command with the `source …/activate`
line shown at the top of *Setup Node.js App*. Older alternatives:

- **Migrations:** under *Remote MySQL®*, allow the build machine's IP, then run `pnpm db:migrate` from the build machine with `DATABASE_URL` pointing to the cPanel host. Remove the remote access afterwards.
- **Setup token:** set a long random `SETUP_TOKEN` in the API application's environment variables, restart it, complete `/setup`, then remove the variable.

## Licence

`license.json` at the root of the package holds the licence server address and public key. The provider
fills it when building (`LICENSE_SERVER_URL=… LICENSE_PUBLIC_KEY=… build-release.sh`) or sends it to the
clinic, which replaces the file with the File Manager and restarts. Empty, the software runs without
licensing. Then *Administration › Licence et mises à jour* → licence key. See [LICENSE_SERVER.md](LICENSE_SERVER.md).

## Upgrading

From 1.0.0: *Administration › Licence et mises à jour › Installer la mise à jour* (backup, installation,
restart and automatic rollback). Manually, or once from 0.x: folder swap described in [UPDATES.md](UPDATES.md)
(never extract a package over an installation: its `config.env` is an empty template). Update the cron command
to `cd ~/dentclinic/cpanel/app && node task.cjs` (see `LISEZ-MOI-CPANEL.txt`).

## Backups

*Administration › Sauvegardes*: backups from the application, nightly automatic backup (taken by the cron
task when the application sleeps), download and restore. Copy backups off the server regularly. See
[BACKUP_RESTORE.md](BACKUP_RESTORE.md).
