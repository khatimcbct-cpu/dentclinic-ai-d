# Environment variables

All variables live in one `.env` file at the repository root (copy `.env.example`). The API
validates them at start-up and refuses to start, listing every problem, if any are invalid. On cPanel,
enter them in each Node.js application's *Environment variables* section instead.

**Never commit `.env`.** It contains the database password and the encryption key.

## API

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | | `development` | `production` on servers. This enables the strict checks below. |
| `DATABASE_URL` | yes | — | `mysql://user:password@host:3306/database`. URL-encode special characters in the password (`@` → `%40`). |
| `DATABASE_POOL_SIZE` | | `10` | Connection pool size (1–100). Use 3–5 on shared hosting. |
| `API_PORT` | | `4000` | Listening port. `PORT` takes precedence when it is set (Passenger and similar platforms). |
| `API_HOST` | | `127.0.0.1` | Listening address. Keep it on loopback behind a reverse proxy. |
| `APP_URL` | | `http://localhost:3000` | Public URL of the web app, e.g. `https://clinic.example.dz`. State-changing requests with a different `Origin`/`Referer` are rejected. |
| `APP_ENCRYPTION_KEY` | production | — | 32 random bytes in base64, used for application-level encryption of secrets (AES-256-GCM). Generate it with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. **Back it up**: losing it makes encrypted values unreadable. |
| `COOKIE_SECURE` | production (`true`) | `false` | Adds the `Secure` flag to cookies. Must be `true` in production, which therefore requires HTTPS. |
| `SESSION_MAX_HOURS` | | `12` | Absolute session lifetime (1–168). The idle timeout is set in clinic settings. |
| `SETUP_TOKEN` | | — | Optional fixed first-run token (≥ 24 characters). If empty, a random token is generated, logged and written to `STORAGE_DIR/setup-token.txt`. Remove it after setup. |
| `STORAGE_DIR` | | `./storage` | Directory for installation files (setup token now; documents later). It must be writable and outside the public web root. |
| `TRUST_PROXY` | | `1` | Number of reverse proxies in front of the API, used to read the client IP from `X-Forwarded-For`. Set `0` when the API is exposed directly. |
| `SWAGGER_ENABLED` | | `false` | Serves the OpenAPI UI at `/api/docs`. Enable it in development only. |
| `LOG_LEVEL` | | `info` | `error`, `warn`, `info` or `debug`. |
| `WHATSAPP_GRAPH_URL` | | `https://graph.facebook.com/v23.0` | Base URL of Meta's Graph API, including the version. Check the version against Meta's changelog when upgrading; versions are retired about two years after release. Change it only to move to a newer version (the tests point it to a local fake server). |
| `OPENAI_BASE_URL` | | `https://api.openai.com/v1` | Address used when the administrator chooses **OpenAI** as the AI provider (chat completions with tools, `GET /models` for the connection test, `/audio/transcriptions`). Groq, Google Gemini, OpenRouter and custom addresses are chosen in Settings › AI receptionist, not here. Change it only for an OpenAI-compatible endpoint you trust as a data processor (the tests point it to a local fake server). |
| `AI_REQUEST_TIMEOUT` | | `30` | Timeout of one AI provider request, in seconds (5–120). |
| `AI_MAX_AUDIO_MB` | | `10` | Largest voice note accepted for transcription, in MB (1–25; the provider accepts 25 MB at most). Keep the reverse proxy's body limit (`client_max_body_size 10m` in the nginx example) at least as large for console recordings. |
| `MESSAGING_WORKER` | | `true` | Runs the WhatsApp sender inside the API process (every minute: queue due reminders, send queued messages, retry temporary failures). Set `false` if you run `pnpm messaging:run` from cron instead. |

WhatsApp credentials (access token, app secret) are **not** environment variables: administrators enter them in
*Administration › WhatsApp*, and they are stored encrypted with `APP_ENCRYPTION_KEY`, which is therefore required to
enable WhatsApp.

The OpenAI API key is not an environment variable either: it is entered in *Administration › Réceptionniste IA*
and stored encrypted with `APP_ENCRYPTION_KEY`. It is never sent to the browser.

### Licensing (Phase 7)

| Variable | Required | Default | Description |
|---|---|---|---|
| `LICENSE_SERVER_URL` | with `LICENSE_PUBLIC_KEY` | — | Address of the provider's licence server. Both empty: licensing off (no trial, no limits). In a release package they come from `license.json` (`serverUrl`, `publicKey`). |
| `LICENSE_PUBLIC_KEY` | with `LICENSE_SERVER_URL` | — | Ed25519 public key of the licence server (base64 DER, shown on its dashboard). Used to verify licence tokens and update manifests offline. Not a secret. |
| `DENTCLINIC_DATA_ROOT` | | set by the launcher | Folder of `config.env`, `license.json`, `storage/` when the code runs from `versions/<x.y.z>/` after an in-app update. Set automatically by `cpanel/app/app.cjs` and `task.cjs`. |

The licence key is not an environment variable: it is entered in *Administration › Licence et mises à jour*
and stored encrypted with `APP_ENCRYPTION_KEY`.

## Web

| Variable | Default | Description |
|---|---|---|
| `API_INTERNAL_URL` | `http://127.0.0.1:4000` | URL the Next.js server uses to proxy `/api/*` to the API. **Read at build time** (Next.js rewrites), so rebuild after changing it. |
| `PORT` / `HOSTNAME` | `3000` / `0.0.0.0` | Listening port and address of the standalone server (`server.js`). |
| `WEB_PORT` | `3000` | Port used by `pnpm dev`. |

## Development and tests only

| Variable | Description |
|---|---|
| `SHADOW_DATABASE_URL` | Shadow database for `pnpm db:migrate:dev` (creating new migrations). |
| `TEST_DATABASE_URL` | Database for `pnpm test:e2e`. Its name **must end in `_test`** because the suite deletes all rows. Defaults to `DATABASE_URL` with `_test` appended. |

## CLI (`pnpm setup:admin`, non-interactive)

`SETUP_CLINIC_NAME`, `SETUP_ADMIN_EMAIL`, `SETUP_ADMIN_FIRST_NAME`, `SETUP_ADMIN_LAST_NAME`,
`SETUP_ADMIN_PASSWORD`. Without them the command prompts for each value. Do not leave them in `.env`.

## Backups (`infrastructure/backup/backup.sh`)

`BACKUP_DIR` (default `./backups`), `BACKUP_RETENTION_DAYS` (default `30`), `BACKUP_GPG_RECIPIENT`
(optional; encrypts archives with this GPG public key).

## Release packages: `config.env` and start-up defaults

In a release package (detected by its `api/migrations` folder), the API also reads `<install>/config.env`
after `.env`. That file is meant to be edited in a web file manager: its parser keeps `#`, `$` and spaces in
values. Explicit values (process environment, `.env`) always take precedence. The API then applies:

| Variable | Default in a release package |
|---|---|
| `NODE_ENV` | `production` |
| `COOKIE_SECURE` | `true` |
| `STORAGE_DIR` | `<install>/storage` |
| `DATABASE_URL` | built from `DB_HOST` (default `localhost`), `DB_PORT` (default `3306`), `DB_NAME`, `DB_USER`, `DB_PASSWORD`, URL-encoded |
| `APP_ENCRYPTION_KEY` | read from `STORAGE_DIR/encryption.key`, generated there (mode 600) on first start |
| `AUTO_MIGRATE` | `true`: pending migrations are applied before the API listens; `false` to run `./migrate.sh` by hand |

`APP_URL` must be set; the API refuses to start with the placeholder value of `config.env`.

`<install>/license.json` (`{"serverUrl": "...", "publicKey": "..."}`) sets `LICENSE_SERVER_URL` and
`LICENSE_PUBLIC_KEY` unless they are already defined; empty values leave licensing off; invalid JSON stops
the start with an explicit message. Updates never replace `config.env`, `license.json` or `storage/`.

## Licence server

Provider side (`apps/license-server`). In development they are read from the repository `.env`; in its
release package from `config.env` (`PUBLIC_URL`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
build the two main ones).

| Variable | Default | Description |
|---|---|---|
| `LICENSE_DATABASE_URL` | — (required) | MySQL database of the licence server (separate from any clinic database). |
| `LICENSE_PUBLIC_URL` | `http://localhost:4100` | Public HTTPS address (cookies, origin checks, dashboard). |
| `LICENSE_PORT` / `LICENSE_HOST` | `4100` / `127.0.0.1` | Listening address (`PORT` from Passenger takes precedence). |
| `LICENSE_STORAGE_DIR` | `<package>/storage` | Signing key, setup code, `releases/`. |
| `LICENSE_GRACE_DAYS` | `30` | Validity of licence tokens, i.e. how long installations work offline (3–90). |
| `LICENSE_COOKIE_SECURE` | `true` in the package | Secure admin cookie; required in production. |
| `LICENSE_SESSION_HOURS` | `8` | Admin session lifetime (1–72). |
| `TRUST_PROXY` | `1` | Reverse proxies in front (client IP for rate limits). |
| `LICENSE_SHADOW_DATABASE_URL`, `LICENSE_TEST_DATABASE_URL` | — | Development: `prisma migrate dev`; e2e tests (name must end in `_test`). |

