/* eslint-disable no-console -- startup script: its output is the Passenger log */
/**
 * cPanel "Setup Node.js App" startup file — SINGLE APPLICATION (recommended).
 * Packaged as <release>/cpanel/app/app.cjs: create ONE application with Application root
 * <release>/cpanel/app, Application URL = the domain root, startup file app.cjs.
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

process.env.NODE_ENV = 'production';
const ROOT = path.resolve(__dirname, '../..');
const WEB_DIR = path.join(ROOT, 'web', 'apps', 'web');
const port = process.env.PORT || 3000;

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
  return "Erreur au démarrage de l'API : voir le fichier stderr.log de l'application (dossier dentclinic/cpanel/app).";
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const STARTING_PAGE =
  '<!doctype html><html lang="fr"><meta charset="utf-8"><meta http-equiv="refresh" content="5">' +
  '<title>Démarrage…</title><body style="font-family:sans-serif;text-align:center;padding:4rem">' +
  "<h1>DentClinic AI DZ démarre…</h1><p>Le premier démarrage peut prendre jusqu'à une minute. Cette page se recharge seule.</p></body></html>";

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  if (url === '/api' || url.startsWith('/api/')) {
    if (api) return api(req, res);
    if (apiError) {
      return sendJson(res, 503, { status: 'error', code: 'errors.internal', message: apiError.hint });
    }
    return sendJson(res, 503, { status: 'starting', code: 'errors.internal', message: 'Démarrage en cours, réessayez dans un instant.' });
  }
  if (web) return web(req, res);
  if (webError) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end("Le site n'a pas pu démarrer : voir stderr.log (dossier dentclinic/cpanel/app).");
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
  await app.prepare();
  web = app.getRequestHandler();
  console.log('Web ready');
})().catch((err) => {
  webError = err;
  console.error('Web failed to start:', err);
});

// The API (ES module) as a request handler.
import(pathToFileURL(path.join(ROOT, 'api', 'dist', 'handler.js')).href)
  .then((m) => m.createApiHandler())
  .then((handler) => {
    api = handler;
    console.log('API ready');
  })
  .catch((err) => {
    apiError = { hint: hintFor(err && err.message) };
    console.error('API failed to start:', err);
  });
