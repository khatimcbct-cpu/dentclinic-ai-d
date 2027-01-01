# Installation

This guide covers a local or development installation. For production, follow
[VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md) or [CPANEL_DEPLOYMENT.md](CPANEL_DEPLOYMENT.md).

## Requirements

- Node.js **22.12+** (`.nvmrc`: 22)
- pnpm **10** (`corepack enable` installs the version pinned in `package.json`)
- MySQL **8.0+** (or MariaDB 10.6+), utf8mb4

## Steps

1. **Install dependencies**

   ```bash
   corepack enable
   pnpm install
   ```

2. **Create the database.** See [DATABASE.md](DATABASE.md#creating-the-database). For end-to-end tests, also create `dentclinic_test`.

3. **Configure** the environment:

   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # paste into APP_ENCRYPTION_KEY
   ```

   Set `DATABASE_URL`. Every variable is described in [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

4. **Apply migrations**

   ```bash
   pnpm build:packages      # builds shared, translations, database (and generates the Prisma client)
   pnpm db:migrate
   ```

5. **Run**

   ```bash
   pnpm dev                 # API http://127.0.0.1:4000/api/v1, web http://localhost:3000
   ```

   Swagger: http://127.0.0.1:4000/api/docs (when `SWAGGER_ENABLED=true`).

## First-run setup (creating the first administrator)

No account exists after installation, and none is seeded. Use **one** of these two methods.

### A. Web wizard (token-protected)

1. On start-up the API logs `Setup required` and writes a one-time token to `storage/setup-token.txt`, readable only by the owner. If `SETUP_TOKEN` is set in `.env`, that value is used instead.
2. Open `http://localhost:3000/setup`, or `/setup?token=…` to prefill the token.
3. Complete the three steps: clinic, main branch, Super Administrator (password: at least 10 characters, with at least one letter and one digit).
4. The token is invalidated as soon as setup completes. Delete `setup-token.txt` and remove `SETUP_TOKEN` from `.env`.

The token prevents anyone who reaches a freshly installed server before you from claiming it.

### B. Command line (shell access instead of the token)

```bash
pnpm --filter @dentclinic/api build
pnpm setup:admin
```

The command prompts for the clinic name and the administrator's details (the password is masked). It only works while no account exists.

## Verifying the installation

```bash
curl http://127.0.0.1:4000/api/v1/health      # {"status":"ok","database":"up",...}
pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e                                   # needs the *_test database
```

## Upgrading

```bash
infrastructure/backup/backup.sh                 # always back up first
git pull && pnpm install && pnpm build
pnpm db:migrate
# restart the API and web processes
```

Reference data (permissions, roles, wilayas) is synchronised automatically when the API starts.

Release packages (cPanel, VPS option A) update from *Administration › Licence et mises à jour*, with a backup
and automatic rollback; see [UPDATES.md](UPDATES.md).

## Licence

Installations from a release package read `license.json` (licence server address and public key, provided by the
software provider). After the first-run setup, enter the licence key in *Administration › Licence et mises à jour*;
the installation runs a 30-day trial until then. See [LICENSE_SERVER.md](LICENSE_SERVER.md). In development,
licensing is off unless `LICENSE_SERVER_URL` and `LICENSE_PUBLIC_KEY` are set.
