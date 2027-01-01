#!/usr/bin/env node
/**
 * Removes packages of a flat (hoisted) node_modules that the application cannot reach from its
 * package.json dependencies. Used for the licence server package: pnpm deploy also installs the
 * Prisma CLI (peer of @prisma/client), which is not used at run time (migrations are applied by
 * @dentclinic/database/migrate) and weighs ~150 MB with its dependencies.
 *   node prune-unreachable.cjs <package-dir> [excluded-package ...]
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2]);
const excluded = new Set(process.argv.slice(3));
const nm = path.join(root, 'node_modules');
const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));

/** Resolves a dependency the way Node does from `from` (nested node_modules first, then up). */
function resolve(name, from) {
  let dir = from;
  while (dir.startsWith(root)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const seen = new Set();
function visit(dir, includeDev = false) {
  if (seen.has(dir)) return;
  seen.add(dir);
  const pkg = read(dir);
  const deps = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies, ...(includeDev ? {} : {}) };
  for (const name of Object.keys(deps)) {
    if (excluded.has(name)) continue;
    const found = resolve(name, dir);
    if (found) visit(found);
  }
}
visit(fs.realpathSync(root));

let removed = 0;
const names = fs.readdirSync(nm).flatMap((n) => (n.startsWith('@') ? fs.readdirSync(path.join(nm, n)).map((s) => `${n}/${s}`) : n.startsWith('.') ? [] : [n]));
for (const name of names) {
  const dir = path.join(nm, name);
  if (!seen.has(fs.realpathSync(dir))) {
    fs.rmSync(dir, { recursive: true, force: true });
    removed++;
  }
}
for (const scope of fs.readdirSync(nm).filter((n) => n.startsWith('@'))) {
  if (fs.readdirSync(path.join(nm, scope)).length === 0) fs.rmdirSync(path.join(nm, scope));
}
fs.rmSync(path.join(nm, '.bin'), { recursive: true, force: true });
process.stdout.write(`prune: removed ${removed} unreachable package(s)\n`);
