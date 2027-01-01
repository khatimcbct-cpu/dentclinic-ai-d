/**
 * cPanel "Setup Node.js App" startup file of the licence server.
 * Application root: <package>/cpanel, startup file: app.cjs (the application root must not
 * contain node_modules on CloudLinux, hence this folder).
 * If the server cannot start (config.env incomplete, database unreachable), a page explains why.
 */
'use strict';
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

import(pathToFileURL(path.resolve(__dirname, '../dist/src/main.js')).href).catch((err) => {
  const message = String((err && err.message) || err).split('\n')[0].slice(0, 500);
  console.error('Licence server failed to start:', err);
  const body = `<!doctype html><meta charset="utf-8"><title>Serveur de licences</title>
<body style="font-family:system-ui;max-width:40rem;margin:3rem auto;padding:0 1rem">
<h1>Le serveur de licences n’a pas démarré</h1>
<p>${message.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</p>
<p>Corrigez <code>config.env</code> (gestionnaire de fichiers), puis cliquez sur « Restart » dans Setup Node.js App.</p></body>`;
  http
    .createServer((_req, res) => {
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body);
    })
    .listen(Number(process.env.PORT || 4100));
});
