/* eslint-disable no-console -- startup script: its output is the Passenger log */
/**
 * Server of one installed version (web + API in one process), started by the launcher
 * (cpanel/app/app.cjs), which chooses the version (see documentation/UPDATES.md).
 *
 * One HTTP server (the one Passenger hooks) sends /api/* to the NestJS API and everything else
 * to Next.js, both running in this process without ports of their own. The hosting's URL
 * routing between two applications (which some hosts get wrong) is therefore not involved.
 *
 * If the API cannot start (incomplete config.env, wrong MySQL credentials...), the site keeps
 * running and https://<domain>/api/v1/health explains the cause in plain French, so the problem
 * can be found without a terminal or log file. Fix config.env, then Restart the application.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

/**
 * @param {{ root: string, dataRoot: string, onApiReady?: () => void, onApiFailed?: (err: unknown) => boolean }} opts
 *   root: folder of this version (api/, web/); dataRoot: folder of config.env and storage/.
 *   onApiFailed returns true when the launcher is rolling back a just-installed version.
 */
function start({ root, dataRoot, onApiReady, onApiFailed }) {
  const ROOT = root;
  const DATA = dataRoot;
  process.env.NODE_ENV = 'production';
  const WEB_DIR = path.join(ROOT, 'web', 'apps', 'web');
  const port = process.env.PORT || 3000;

  const STARTED = Date.now();

  // Hosts often hide Passenger's stderr.log: everything written to the console is also appended
  // to <install>/storage/app.log, which File Manager shows. The file is private to the account
  // (mode 600). It can hold the setup token, like storage/setup-token.txt next to it.
  const LOG_FILE = path.join(DATA, 'storage', 'app.log');
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true, mode: 0o700 });
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 1024 * 1024) fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
  } catch {
    /* logging to the file is best effort */
  }
  const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
  const stripAnsi = (t) => t.replace(ANSI, '');
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    stream.write = (chunk, ...rest) => {
      try {
        fs.appendFileSync(LOG_FILE, stripAnsi(String(chunk)), { mode: 0o600 });
      } catch {
        /* ignore */
      }
      return write(chunk, ...rest);
    };
  }
  function usage() {
    let threads = '?';
    try {
      threads = /Threads:\s+(\d+)/.exec(fs.readFileSync('/proc/self/status', 'utf8'))[1];
    } catch {
      /* not Linux */
    }
    const mb = (n) => Math.round(n / 1048576);
    const m = process.memoryUsage();
    return `rss=${mb(m.rss)}MB heap=${mb(m.heapUsed)}MB threads=${threads} uptime=${Math.round(process.uptime())}s`;
  }
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGUSR1', 'SIGUSR2']) {
    process.on(sig, () => {
      console.error(`${new Date().toISOString()} received ${sig} (${usage()}), exiting`);
      process.exit(0);
    });
  }
  process.on('exit', (code) => console.error(`${new Date().toISOString()} exit code ${code} (${usage()})`));
  // Heartbeat: shows in app.log how long each process lives and how much it uses. A process that
  // disappears without "received SIG…" or "exit" was killed by the host (memory/process limits).
  setInterval(() => console.error(`${new Date().toISOString()} alive ${usage()}`), 60_000).unref();
  process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
  process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
  console.error(
    `\n=== ${new Date().toISOString()} DentClinic starting (Node ${process.version}, pid ${process.pid}, ` +
      `NODE_OPTIONS=${process.env.NODE_OPTIONS || '-'}, UV_THREADPOOL_SIZE=${process.env.UV_THREADPOOL_SIZE || '-'}) ===`,
  );

  // Human-readable start-up progress, shown by /api/v1/health while starting.
  const step = { web: 'démarrage du site…', api: "démarrage de l'API…" };

  // Requests that arrive while starting wait for the part they need (up to WAIT_MS) instead of
  // failing: the host may start a fresh process for any request.
  const WAIT_MS = 45_000;
  let markApi;
  let markWeb;
  const apiSettled = new Promise((r) => (markApi = r));
  const webSettled = new Promise((r) => (markWeb = r));
  const within = (p) => Promise.race([p, new Promise((r) => setTimeout(r, WAIT_MS))]);

  let api; // request handler once ready
  let apiError; // { hint } if the API failed to start
  let web;
  let webError;

  function hintFor(message) {
    const m = String(message);
    const fill = /Configuration incomplete: fill (.*) in /.exec(m);
    if (fill) return `config.env incomplet : remplissez ${fill[1]} (dossier dentclinic), puis Restart.`;
    if (/Access denied/i.test(m))
      return "MySQL refuse la connexion : vérifiez DB_USER et DB_PASSWORD dans config.env, et que l'utilisateur a TOUS LES PRIVILÈGES sur la base.";
    if (/Unknown database/i.test(m)) return 'Base de données introuvable : vérifiez DB_NAME dans config.env (nom complet avec le préfixe cPanel).';
    if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT/.test(m)) return 'Serveur MySQL injoignable : vérifiez DB_HOST dans config.env (normalement localhost).';
    if (/APP_URL/.test(m)) return 'APP_URL invalide dans config.env : indiquez https://votre-domaine';
    return "Erreur au démarrage de l'API : voir le fichier dentclinic/storage/app.log (Gestionnaire de fichiers).";
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  const STARTING_PAGE =
    '<!doctype html><html lang="fr"><meta charset="utf-8"><meta http-equiv="refresh" content="5">' +
    '<title>Démarrage…</title><body style="font-family:sans-serif;text-align:center;padding:4rem">' +
    "<h1>DentClinic AI DZ démarre…</h1><p>Le premier démarrage peut prendre jusqu'à une minute. Cette page se recharge seule.</p></body></html>";

  const server = http.createServer(async (req, res) => {
    const url = req.url || '/';
    const isApi = url === '/api' || url.startsWith('/api/');
    if (isApi ? !api && !apiError : !web && !webError) await within(isApi ? apiSettled : webSettled);
    if (isApi) {
      if (api) return api(req, res);
      if (apiError) {
        return sendJson(res, 503, { status: 'error', code: 'errors.internal', message: apiError.hint, log: 'dentclinic/storage/app.log' });
      }
      return sendJson(res, 503, {
        status: 'starting',
        code: 'errors.internal',
        message: 'Démarrage en cours, réessayez dans un instant.',
        seconds: Math.round((Date.now() - STARTED) / 1000),
        api: step.api,
        web: step.web,
        log: 'dentclinic/storage/app.log',
      });
    }
    if (web) return web(req, res);
    if (webError) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end("Le site n'a pas pu démarrer : voir le fichier dentclinic/storage/app.log (Gestionnaire de fichiers).");
    }
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '5' });
    res.end(STARTING_PAGE);
  });

  // Listen first: Passenger waits for this before routing traffic, and the API's first start
  // (migrations) can take a while.
  server.listen(port, () => console.log(`DentClinic listening (${port})`));

  // Next.js, as in its standalone server.js but as a request handler.
  (async () => {
    const { config } = JSON.parse(fs.readFileSync(path.join(WEB_DIR, '.next', 'required-server-files.json'), 'utf8'));
    process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
    process.chdir(WEB_DIR);
    const next = require(require.resolve('next', { paths: [WEB_DIR] }));
    const app = next({ dir: WEB_DIR, dev: false, conf: config, customServer: true, hostname: 'localhost', port: Number(port) || 3000 });
    step.web = 'préparation du site…';
    await app.prepare();
    web = app.getRequestHandler();
    step.web = 'prêt';
    markWeb();
    console.log(`Web ready (${usage()})`);
  })().catch((err) => {
    webError = err;
    step.web = `erreur : ${err && err.message}`;
    markWeb();
    console.error('Web failed to start:', err);
  });

  // The API (ES module) as a request handler.
  import(pathToFileURL(path.join(ROOT, 'api', 'dist', 'handler.js')).href)
    .then((m) => {
      step.api = 'connexion à MySQL et création des tables…';
      return m.createApiHandler();
    })
    .then((handler) => {
      api = handler;
      step.api = 'prêt';
      markApi();
      console.log(`API ready (${usage()})`);
      if (onApiReady) onApiReady();
    })
    .catch((err) => {
      console.error('API failed to start:', err);
      const rollingBack = onApiFailed ? onApiFailed(err) : false;
      apiError = {
        hint: rollingBack
          ? "La nouvelle version n'a pas pu démarrer : retour automatique à la version précédente. Rechargez la page dans une minute."
          : hintFor(err && err.message),
      };
      markApi();
    });
}

module.exports = { start };
