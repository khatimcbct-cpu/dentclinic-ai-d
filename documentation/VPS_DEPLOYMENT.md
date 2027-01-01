# VPS deployment

Reference setup: Ubuntu 24.04 / Debian 12, Nginx, MySQL 8, Node.js 22 LTS, systemd. Files are in `infrastructure/vps/`.

## 1. Server preparation

```bash
sudo apt update && sudo apt install -y nginx mysql-server certbot python3-certbot-nginx ufw
# Node.js 22 (NodeSource or your distribution's packages), then:
sudo corepack enable
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
sudo adduser --system --group --home /opt/dentclinic dentclinic
```

Secure MySQL (`sudo mysql_secure_installation`) and create the database and user (see [DATABASE.md](DATABASE.md)).
MySQL must listen on `127.0.0.1` only (the default).

## 2. Install the application

Either build directly on the VPS (needs about 2 GB of RAM for the Next.js build) or upload a release package built
with `infrastructure/scripts/build-release.sh` (see [CPANEL_DEPLOYMENT.md](CPANEL_DEPLOYMENT.md)).

### Option A — release package (recommended: in-app updates with rollback)

```bash
sudo mkdir -p /opt/dentclinic && sudo chown dentclinic: /opt/dentclinic
sudo -u dentclinic tar -C /opt -xzf dentclinic-X.Y.Z.tar.gz
sudo -u dentclinic bash -c 'cp -a /opt/dentclinic-X.Y.Z/. /opt/dentclinic/ && rm -rf /opt/dentclinic-X.Y.Z'
sudo -u dentclinic nano /opt/dentclinic/config.env      # APP_URL, DB_NAME, DB_USER, DB_PASSWORD
sudo -u dentclinic nano /opt/dentclinic/license.json    # provided by the software provider (or empty)
sudo cp /opt/dentclinic/infrastructure/vps/dentclinic.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now dentclinic
```

One service (`dentclinic`) runs the launcher on `127.0.0.1:3000`: web and API in one process, migrations
applied at start-up, `Restart=always` so that in-app updates can restart it. In Nginx, send **every** path
(including `/api/`) to `127.0.0.1:3000`. Schedule the tasks every 5 minutes (`crontab -u dentclinic -e`):

```
*/5 * * * * cd /opt/dentclinic/cpanel/app && /usr/bin/node task.cjs >> /opt/dentclinic/storage/tasks.log 2>&1
```

Updates: *Administration › Licence et mises à jour* (see [UPDATES.md](UPDATES.md)).

### Option B — build from the repository (two services, updates with git)

Building on the VPS:

```bash
sudo -u dentclinic -H bash
cd /opt/dentclinic
git clone <repository> .
pnpm install --frozen-lockfile
cp .env.example .env && chmod 600 .env      # edit: see below
pnpm build
pnpm db:migrate
# Next.js standalone needs its static assets next to it:
cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static
cp -r apps/web/public apps/web/.next/standalone/apps/web/public
```

Production `.env` values:

```ini
NODE_ENV=production
DATABASE_URL="mysql://dentclinic:PASSWORD@127.0.0.1:3306/dentclinic"
API_HOST=127.0.0.1
API_PORT=4000
APP_URL=https://clinic.example.dz
APP_ENCRYPTION_KEY=<32 random bytes, base64>
COOKIE_SECURE=true
STORAGE_DIR=/opt/dentclinic/storage
TRUST_PROXY=1
SWAGGER_ENABLED=false
```

## 3. systemd services

```bash
sudo cp infrastructure/vps/dentclinic-api.service infrastructure/vps/dentclinic-web.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dentclinic-api dentclinic-web
journalctl -u dentclinic-api -f        # the setup token appears here on first start
```

Both services run as the unprivileged `dentclinic` user, bind to `127.0.0.1` and use systemd sandboxing
(`ProtectSystem=strict`; only `storage/` is writable). If you install somewhere other than `/opt/dentclinic`,
adjust the paths in the unit files. If you use a release package, point the API service's
`WorkingDirectory` at `<release>/api` and the web service's at `<release>/web/apps/web`.

pm2 works as an alternative: `pm2 start apps/api/dist/main.js --name dentclinic-api` and
`pm2 start apps/web/.next/standalone/apps/web/server.js --name dentclinic-web`, plus `pm2 save` and `pm2 startup`.

## 4. Nginx and HTTPS

```bash
sudo cp infrastructure/vps/nginx.conf /etc/nginx/sites-available/dentclinic
sudo sed -i 's/clinic.example.dz/YOUR.DOMAIN/g' /etc/nginx/sites-available/dentclinic
sudo ln -s /etc/nginx/sites-available/dentclinic /etc/nginx/sites-enabled/
sudo certbot certonly --nginx -d YOUR.DOMAIN       # obtain the certificate first
sudo nginx -t && sudo systemctl reload nginx
```

Nginx terminates TLS, adds HSTS, rate-limits `/api/`, blocks `/api/docs`, and routes `/api/` directly to
the API (`TRUST_PROXY=1`) and everything else to Next.js.

## 5. First-run setup

Get the token with `sudo cat /opt/dentclinic/storage/setup-token.txt` (or from the journal), open
`https://YOUR.DOMAIN/setup`, then delete the file. Alternative: `cd /opt/dentclinic && sudo -u dentclinic pnpm setup:admin`.

## 6. Operations

- **Backups**: add a cron entry for the `dentclinic` user: `30 2 * * * /opt/dentclinic/infrastructure/backup/backup.sh /opt/dentclinic/.env`. Copy the archives off-site. See [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
- **Updates**: back up, run `git pull && pnpm install --frozen-lockfile && pnpm build && pnpm db:migrate`, copy the static assets as in step 2, then `sudo systemctl restart dentclinic-api dentclinic-web`.
- **OS**: enable `unattended-upgrades`. Consider fail2ban for SSH.
- **WhatsApp**: the sender runs inside the API service (`MESSAGING_WORKER=true`). Configure it in *Administration › WhatsApp* and register `https://YOUR.DOMAIN/api/v1/webhooks/whatsapp` with the verify token in Meta for Developers (field `messages`). The provided Nginx configuration serves `/api/v1/webhooks/` without the per-IP rate limit, since Meta sends bursts from few addresses.
- **Health**: `curl -s https://YOUR.DOMAIN/api/v1/health` for uptime monitoring.
