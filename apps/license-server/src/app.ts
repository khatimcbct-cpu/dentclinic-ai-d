import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { compareVersions, licenseCheckRequestSchema, licenseKeySchema, type ReleaseManifest } from '@dentclinic/shared';
import { signData } from '@dentclinic/shared/license-token';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { z } from 'zod';
import { AdminAuth, hashPassword, verifyPassword } from './admin-auth.js';
import { PACKAGE_ROOT, type LicenseServerConfig } from './config.js';
import type { Db } from './db.js';
import type { Admin, Prisma } from '../generated/prisma/client.js';
import { HttpError } from './http-error.js';
import type { SigningKeys } from './keys.js';
import { LicensingService, generateLicenseKey, hashKey, licenseFeatures } from './licensing.js';
import { RateLimiter } from './rate-limit.js';
import {
  clinicSchema,
  createLicenseSchema,
  licenseSchema,
  licenseStatusSchema,
  loginSchema,
  passwordSchema,
  releaseSchema,
  setupSchema,
} from './schemas.js';

export const SERVER_VERSION = (JSON.parse(readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as { version: string }).version;
const COOKIE = 'dcl_admin';
const ADMIN_HEADER = 'x-requested-with';
const ADMIN_HEADER_VALUE = 'dcl-admin';
const RELEASE_FILE = /^dentclinic-(\d+\.\d+\.\d+)\.tar\.gz$/;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express request augmentation
  namespace Express {
    interface Request {
      admin?: Admin;
    }
  }
}

type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).then((body) => {
    if (body !== undefined && !res.headersSent) res.json(body);
  }, next);
};

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  throw new HttpError(
    400,
    'validation',
    'Données invalides',
    r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  );
}

const idParam = (req: Request) => {
  const id = String(req.params['id'] ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'not_found', 'Introuvable');
  return id;
};

function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

export interface AppDeps {
  config: LicenseServerConfig;
  db: Db;
  keys: SigningKeys;
}

export function createApp({ config, db, keys }: AppDeps): express.Express {
  const app = express();
  // Hash of a random password, checked when the e-mail is unknown so that timing does not reveal it.
  const dummyHash = hashPassword(randomUUID());
  const auth = new AdminAuth(db, config.LICENSE_STORAGE_DIR, config.LICENSE_SESSION_HOURS);
  const licensing = new LicensingService(db, keys, config);
  const releasesDir = path.join(config.LICENSE_STORAGE_DIR, 'releases');
  const publicOrigin = new URL(config.LICENSE_PUBLIC_URL).origin;
  const limits = {
    check: new RateLimiter(config.NODE_ENV === 'test' ? 1000 : 30, 60_000),
    download: new RateLimiter(config.NODE_ENV === 'test' ? 1000 : 10, 3_600_000),
    login: new RateLimiter(config.NODE_ENV === 'test' ? 1000 : 10, 15 * 60_000),
  };
  const limited = (limiter: RateLimiter, key: string) => {
    if (!limiter.take(key)) throw new HttpError(429, 'too_many_requests', 'Trop de tentatives, réessayez plus tard.');
  };

  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], formAction: ["'self'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '64kb' }));

  const audit = (req: Request, action: string, target: string | null, details?: Prisma.InputJsonValue) =>
    db.auditLog.create({ data: { id: randomUUID(), adminId: req.admin?.id ?? null, action, target, details, ip: req.ip ?? null } });

  // ───────────── Public API (installations) ─────────────
  const api = express.Router();

  api.get('/health', route(async () => {
    await db.$queryRaw`SELECT 1`;
    return { status: 'ok', version: SERVER_VERSION };
  }));

  api.post('/licenses/check', route(async (req) => {
    limited(limits.check, req.ip ?? '?');
    return licensing.check(parse(licenseCheckRequestSchema, req.body), req.ip);
  }));

  api.get('/releases/:version/package', route(async (req, res) => {
    limited(limits.download, req.ip ?? '?');
    const key = parse(licenseKeySchema, req.get('x-license-key') ?? '');
    const installationId = String(req.get('x-installation-id') ?? '');
    const version = String(req.params['version']);
    if (!/^[0-9a-f-]{36}$/.test(installationId) || !/^\d+\.\d+\.\d+$/.test(version)) {
      throw new HttpError(400, 'validation', 'Invalid request');
    }
    const release = await licensing.packageAccess(key, installationId, version);
    const file = path.join(releasesDir, release.fileName);
    if (!existsSync(file)) throw new HttpError(410, 'package_missing', 'The package file is missing on the server.');
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Length', String(statSync(file).size));
    res.setHeader('Content-Disposition', `attachment; filename="${release.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    await new Promise<void>((resolve, reject) => {
      createReadStream(file).on('error', reject).pipe(res).on('finish', resolve).on('error', reject);
    });
    return undefined;
  }));

  // ───────────── Administration API (provider) ─────────────
  const admin = express.Router();

  // Unsafe requests must come from the admin page itself: same origin and a custom header that a
  // cross-site form cannot set. The session cookie is also SameSite=Strict.
  admin.use((req, _res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.get('origin');
    if ((origin && origin !== publicOrigin) || req.get(ADMIN_HEADER) !== ADMIN_HEADER_VALUE) {
      return next(new HttpError(403, 'csrf', 'Requête refusée'));
    }
    next();
  });

  const setCookie = (res: Response, token: string) =>
    res.cookie(COOKIE, token, {
      httpOnly: true,
      secure: config.LICENSE_COOKIE_SECURE,
      sameSite: 'strict',
      path: '/',
      maxAge: config.LICENSE_SESSION_HOURS * 3_600_000,
    });

  admin.get('/setup', route(async () => ({ needsSetup: await auth.needsSetup() })));

  admin.post('/setup', route(async (req, res) => {
    limited(limits.login, `setup:${req.ip}`);
    const input = parse(setupSchema, req.body);
    if (!(await auth.needsSetup())) throw new HttpError(409, 'already_setup', 'Un administrateur existe déjà.');
    if (!(await auth.checkSetupToken(input.token))) throw new HttpError(403, 'setup_token', "Code d'installation incorrect.");
    const created = await db.admin.create({
      data: { id: randomUUID(), email: input.email, name: input.name, passwordHash: await hashPassword(input.password) },
    });
    await auth.finishSetup();
    req.admin = created;
    await audit(req, 'admin.setup', created.id);
    setCookie(res, await auth.createSession(created.id, req.ip));
    return { id: created.id, name: created.name, email: created.email };
  }));

  admin.post('/login', route(async (req, res) => {
    const input = parse(loginSchema, req.body);
    limited(limits.login, `login:${req.ip}`);
    limited(limits.login, `login:${input.email}`);
    const found = await db.admin.findUnique({ where: { email: input.email } });
    // Verify against a dummy hash when the e-mail is unknown, so timing does not reveal it.
    const ok = await verifyPassword(found?.passwordHash ?? (await dummyHash), input.password);
    if (!found || !ok) {
      await db.auditLog.create({ data: { id: randomUUID(), action: 'admin.login_failed', target: input.email, ip: req.ip ?? null } });
      throw new HttpError(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
    }
    await db.admin.update({ where: { id: found.id }, data: { lastLoginAt: new Date() } });
    req.admin = found;
    await audit(req, 'admin.login', found.id);
    setCookie(res, await auth.createSession(found.id, req.ip));
    return { id: found.id, name: found.name, email: found.email };
  }));

  admin.post('/logout', route(async (req, res) => {
    await auth.destroy(req.cookies?.[COOKIE] as string | undefined);
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }));

  // Everything below requires a session.
  admin.use((req, _res, next) => {
    auth.resolve(req.cookies?.[COOKIE] as string | undefined).then((found) => {
      if (!found) return next(new HttpError(401, 'unauthenticated', 'Session expirée, reconnectez-vous.'));
      req.admin = found;
      next();
    }, next);
  });

  admin.get('/me', route(async (req) => ({ id: req.admin!.id, name: req.admin!.name, email: req.admin!.email })));

  admin.post('/me/password', route(async (req) => {
    const input = parse(passwordSchema, req.body);
    if (!(await verifyPassword(req.admin!.passwordHash, input.currentPassword))) {
      throw new HttpError(400, 'current_password', 'Mot de passe actuel incorrect.');
    }
    await db.admin.update({ where: { id: req.admin!.id }, data: { passwordHash: await hashPassword(input.newPassword) } });
    await auth.destroyAll(req.admin!.id, req.cookies?.[COOKIE] as string);
    await audit(req, 'admin.password_changed', req.admin!.id);
    return { ok: true };
  }));

  admin.get('/overview', route(async () => {
    const [clinics, licenses, active, installations, seen7d, latest] = await Promise.all([
      db.clinic.count(),
      db.license.count(),
      db.license.count({ where: { status: 'ACTIVE' } }),
      db.installation.count({ where: { deactivatedAt: null } }),
      db.installation.count({ where: { deactivatedAt: null, lastSeenAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
      licensing.latestRelease(),
    ]);
    return {
      version: SERVER_VERSION,
      publicKey: keys.publicKey,
      serverUrl: config.LICENSE_PUBLIC_URL,
      graceDays: config.LICENSE_GRACE_DAYS,
      counts: { clinics, licenses, activeLicenses: active, installations, seenLast7Days: seen7d },
      latestRelease: latest?.version ?? null,
    };
  }));

  // Clinics
  admin.get('/clinics', route(async () => {
    const rows = await db.clinic.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { licenses: true } } } });
    return rows.map(({ _count, ...c }) => ({ ...c, licenseCount: _count.licenses }));
  }));
  admin.post('/clinics', route(async (req) => {
    const data = parse(clinicSchema, req.body);
    const created = await db.clinic.create({ data: { id: randomUUID(), ...data } });
    await audit(req, 'clinic.created', created.id, { name: created.name });
    return created;
  }));
  admin.put('/clinics/:id', route(async (req) => {
    const id = idParam(req);
    const data = parse(clinicSchema, req.body);
    if (!(await db.clinic.findUnique({ where: { id } }))) throw new HttpError(404, 'not_found', 'Clinique introuvable');
    const updated = await db.clinic.update({ where: { id }, data });
    await audit(req, 'clinic.updated', id, { name: updated.name });
    return updated;
  }));
  admin.delete('/clinics/:id', route(async (req) => {
    const id = idParam(req);
    if (await db.license.count({ where: { clinicId: id } })) {
      throw new HttpError(409, 'clinic_has_licenses', 'Cette clinique a des licences : révoquez-les au lieu de supprimer la clinique.');
    }
    const deleted = await db.clinic.deleteMany({ where: { id } });
    if (!deleted.count) throw new HttpError(404, 'not_found', 'Clinique introuvable');
    await audit(req, 'clinic.deleted', id);
    return { ok: true };
  }));

  // Licences
  const licenseDto = async (id: string) => {
    const l = await db.license.findUniqueOrThrow({
      where: { id },
      include: { clinic: { select: { id: true, name: true } }, installations: { where: { deactivatedAt: null }, select: { id: true } } },
    });
    const { keyHash: _k, installations, ...rest } = l;
    return { ...rest, features: licenseFeatures(l.features), activeInstallations: installations.length };
  };

  admin.get('/licenses', route(async (req) => {
    const clinicId = typeof req.query['clinicId'] === 'string' ? req.query['clinicId'] : undefined;
    const rows = await db.license.findMany({
      where: clinicId ? { clinicId } : {},
      orderBy: { createdAt: 'desc' },
      include: { clinic: { select: { id: true, name: true } }, installations: { where: { deactivatedAt: null }, select: { id: true } } },
    });
    return rows.map(({ keyHash: _k, installations, ...l }) => ({ ...l, features: licenseFeatures(l.features), activeInstallations: installations.length }));
  }));

  admin.post('/licenses', route(async (req) => {
    const input = parse(createLicenseSchema, req.body);
    if (!(await db.clinic.findUnique({ where: { id: input.clinicId } }))) throw new HttpError(404, 'not_found', 'Clinique introuvable');
    const key = generateLicenseKey();
    const id = randomUUID();
    await db.license.create({ data: { id, ...input, keyHash: hashKey(key), keyHint: key.slice(-4) } });
    await audit(req, 'license.created', id, { clinicId: input.clinicId, plan: input.plan, features: input.features });
    // The key is returned once and never stored in clear.
    return { license: await licenseDto(id), key };
  }));

  admin.put('/licenses/:id', route(async (req) => {
    const id = idParam(req);
    const input = parse(licenseSchema, req.body);
    if (!(await db.license.findUnique({ where: { id } }))) throw new HttpError(404, 'not_found', 'Licence introuvable');
    await db.license.update({ where: { id }, data: input });
    await audit(req, 'license.updated', id, { ...input, expiresAt: input.expiresAt?.toISOString() ?? null, maintenanceUntil: input.maintenanceUntil?.toISOString() ?? null });
    return licenseDto(id);
  }));

  admin.post('/licenses/:id/status', route(async (req) => {
    const id = idParam(req);
    const input = parse(licenseStatusSchema, req.body);
    const current = await db.license.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'not_found', 'Licence introuvable');
    if (current.status === 'REVOKED') throw new HttpError(409, 'revoked', 'Une licence révoquée ne peut plus être modifiée.');
    if (input.status !== 'ACTIVE' && !input.reason) {
      throw new HttpError(400, 'validation', 'Données invalides', [{ path: 'reason', message: 'Motif obligatoire' }]);
    }
    await db.license.update({ where: { id }, data: { status: input.status, statusReason: input.reason } });
    await audit(req, `license.${input.status.toLowerCase()}`, id, { reason: input.reason });
    return licenseDto(id);
  }));

  admin.post('/licenses/:id/regenerate-key', route(async (req) => {
    const id = idParam(req);
    const current = await db.license.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'not_found', 'Licence introuvable');
    if (current.status === 'REVOKED') throw new HttpError(409, 'revoked', 'Une licence révoquée ne peut plus être modifiée.');
    const key = generateLicenseKey();
    await db.license.update({ where: { id }, data: { keyHash: hashKey(key), keyHint: key.slice(-4) } });
    await audit(req, 'license.key_regenerated', id);
    return { license: await licenseDto(id), key };
  }));

  // Installations
  admin.get('/installations', route(async (req) => {
    const licenseId = typeof req.query['licenseId'] === 'string' ? req.query['licenseId'] : undefined;
    return db.installation.findMany({
      where: licenseId ? { licenseId } : {},
      orderBy: { lastSeenAt: 'desc' },
      take: 500,
      include: { license: { select: { id: true, keyHint: true, clinic: { select: { name: true } } } } },
    });
  }));
  admin.post('/installations/:id/deactivate', route(async (req) => {
    const id = idParam(req);
    const updated = await db.installation.updateMany({ where: { id, deactivatedAt: null }, data: { deactivatedAt: new Date() } });
    if (!updated.count) throw new HttpError(404, 'not_found', 'Installation introuvable ou déjà désactivée');
    await audit(req, 'installation.deactivated', id);
    return { ok: true };
  }));

  // Releases: package files are uploaded to <storage>/releases with the hosting's file manager,
  // then published here (hash computed by the server, manifest signed with the licence key).
  admin.get('/releases', route(async () => {
    mkdirSync(releasesDir, { recursive: true, mode: 0o700 });
    const releases = await db.release.findMany();
    const known = new Set(releases.map((r) => r.fileName));
    const files = readdirSync(releasesDir)
      .filter((f) => RELEASE_FILE.test(f) && !known.has(f))
      .map((f) => ({ fileName: f, size: statSync(path.join(releasesDir, f)).size }));
    return {
      folder: releasesDir,
      releases: releases
        .sort((a, b) => compareVersions(b.version, a.version))
        .map(({ manifest: _m, signature: _s, size, ...r }) => ({ ...r, size: Number(size), fileExists: existsSync(path.join(releasesDir, r.fileName)) })),
      files,
    };
  }));

  admin.post('/releases', route(async (req) => {
    const input = parse(releaseSchema, req.body);
    const version = RELEASE_FILE.exec(input.fileName)![1]!;
    const file = path.join(releasesDir, input.fileName);
    if (!existsSync(file)) throw new HttpError(404, 'file_missing', `Fichier introuvable dans ${releasesDir}`);
    if (await db.release.findUnique({ where: { version } })) throw new HttpError(409, 'release_exists', 'Cette version est déjà publiée.');
    const sha256 = await sha256File(file);
    const sumFile = `${file}.sha256`;
    if (existsSync(sumFile)) {
      const expected = readFileSync(sumFile, 'utf8').trim().split(/\s+/)[0];
      if (expected !== sha256) throw new HttpError(400, 'checksum', 'Le fichier ne correspond pas à son .sha256 : envoi incomplet ? Renvoyez-le.');
    }
    const size = statSync(file).size;
    const publishedAt = new Date();
    const manifest: ReleaseManifest = { version, publishedAt: publishedAt.toISOString(), sha256, size, notes: input.notes };
    const manifestJson = JSON.stringify(manifest);
    const created = await db.release.create({
      data: {
        id: randomUUID(),
        version,
        fileName: input.fileName,
        sha256,
        size: BigInt(size),
        notes: input.notes,
        publishedAt,
        manifest: manifestJson,
        signature: signData(manifestJson, keys.privateKeyPem),
      },
    });
    await audit(req, 'release.published', created.id, { version, sha256, size });
    return { id: created.id, version, sha256, size };
  }));

  for (const [action, isPublished] of [['publish', true], ['unpublish', false]] as const) {
    admin.post(`/releases/:id/${action}`, route(async (req) => {
      const id = idParam(req);
      const updated = await db.release.updateMany({ where: { id }, data: { isPublished } });
      if (!updated.count) throw new HttpError(404, 'not_found', 'Version introuvable');
      await audit(req, `release.${action}ed`, id);
      return { ok: true };
    }));
  }

  admin.get('/audit', route(async () =>
    db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
  ));

  app.use('/api/v1/admin', admin);
  app.use('/api/v1', api);

  // Administration page (static, same origin, strict CSP).
  app.get('/', (_req, res) => res.redirect('/admin/'));
  app.use('/admin', express.static(path.join(PACKAGE_ROOT, 'public'), { index: 'index.html', maxAge: 0 }));

  app.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'Not found')));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ code: err.code, message: err.message, ...(err.issues ? { issues: err.issues } : {}) });
      return;
    }
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      res.status(status).json({ code: 'bad_request', message: 'Bad request' });
      return;
    }
    console.error(err);
    res.status(500).json({ code: 'internal', message: 'Internal error' });
  });
  return app;
}
