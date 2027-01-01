import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { verifyData, verifyLicenseToken } from '@dentclinic/shared/license-token';
import request from 'supertest';
import { AdminAuth } from '../src/admin-auth.js';
import { ADMIN_HEADERS, createTestServer } from './helpers.js';

type Server = Awaited<ReturnType<typeof createTestServer>>;

describe('licence server', () => {
  let s: Server;
  let agent: ReturnType<typeof request.agent>;
  const password = 'Provider-Pass-2027';

  const checkBody = (licenseKey: string, installationId: string, version = '1.0.0') => ({
    licenseKey,
    installationId,
    version,
    host: 'clinique.example.dz',
    status: { mode: 'TRIAL', node: 'v22.12.0', platform: 'linux', uptime: 120 },
  });

  beforeAll(async () => {
    s = await createTestServer();
    agent = request.agent(s.app);
  });
  afterAll(async () => {
    await s.db.$disconnect();
  });

  it('creates the first administrator only with the setup code', async () => {
    const lines: string[] = [];
    await new AdminAuth(s.db, s.storage, 8).ensureSetupToken((l) => lines.push(l));
    const { readFileSync } = await import('node:fs');
    const token = readFileSync(path.join(s.storage, 'setup-token.txt'), 'utf8').trim();

    expect((await agent.get('/api/v1/admin/setup')).body).toEqual({ needsSetup: true });
    const body = { token: 'wrong-code', name: 'Fournisseur', email: 'Admin@Provider.dz', password };
    expect((await agent.post('/api/v1/admin/setup').set(ADMIN_HEADERS).send(body)).status).toBe(403);
    // Cross-site request (no custom header) is refused before anything else.
    expect((await agent.post('/api/v1/admin/setup').send({ ...body, token })).status).toBe(403);
    const ok = await agent.post('/api/v1/admin/setup').set(ADMIN_HEADERS).send({ ...body, token });
    expect(ok.status).toBe(200);
    expect(ok.headers['set-cookie']?.[0]).toMatch(/dcl_admin=.*HttpOnly.*SameSite=Strict/i);
    expect((await agent.post('/api/v1/admin/setup').set(ADMIN_HEADERS).send({ ...body, token })).status).toBe(409);
    expect((await agent.get('/api/v1/admin/me')).body.email).toBe('admin@provider.dz');
  });

  it('rejects unauthenticated admin calls and wrong passwords', async () => {
    expect((await request(s.app).get('/api/v1/admin/clinics')).status).toBe(401);
    const bad = await request(s.app).post('/api/v1/admin/login').set(ADMIN_HEADERS).send({ email: 'admin@provider.dz', password: 'nope' });
    expect(bad.status).toBe(401);
    const other = await request(s.app).post('/api/v1/admin/login').set({ ...ADMIN_HEADERS, Origin: 'https://evil.example' }).send({ email: 'admin@provider.dz', password });
    expect(other.status).toBe(403);
  });

  let clinicId: string;
  let licenseId: string;
  let key: string;

  it('creates a clinic and a licence whose key is shown once and stored hashed', async () => {
    const c = await agent.post('/api/v1/admin/clinics').set(ADMIN_HEADERS).send({ name: 'Clinique El Amel', phone: '0555 12 34 56', wilayaCode: 16 });
    expect(c.status).toBe(200);
    clinicId = c.body.id;

    const invalid = await agent.post('/api/v1/admin/licenses').set(ADMIN_HEADERS).send({ clinicId, plan: 'SUBSCRIPTION', features: [] });
    expect(invalid.status).toBe(400);
    expect(invalid.body.issues[0].path).toBe('expiresAt');

    const l = await agent.post('/api/v1/admin/licenses').set(ADMIN_HEADERS).send({
      clinicId,
      plan: 'LIFETIME',
      features: ['whatsapp', 'ai'],
      maxUsers: 5,
      maxInstallations: 1,
      maintenanceUntil: '2099-12-31',
    });
    expect(l.status).toBe(200);
    key = l.body.key;
    licenseId = l.body.license.id;
    expect(key).toMatch(/^DCL(-[0-9A-Z]{4}){4}$/);
    expect(l.body.license.keyHash).toBeUndefined();
    const row = await s.db.license.findUniqueOrThrow({ where: { id: licenseId } });
    expect(row.keyHash).not.toContain(key);
    expect(JSON.stringify((await agent.get('/api/v1/admin/licenses')).body)).not.toContain(key);
    expect((await agent.delete(`/api/v1/admin/clinics/${clinicId}`).set(ADMIN_HEADERS)).status).toBe(409);
  });

  const inst1 = randomUUID();

  it('activates an installation and returns a token signed for it', async () => {
    const r = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key.toLowerCase().replace(/-/g, ' '), inst1));
    expect(r.status).toBe(200);
    const check = verifyLicenseToken(r.body.token, s.keys.publicKey);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.payload).toMatchObject({ inst: inst1, lid: licenseId, clinic: 'Clinique El Amel', plan: 'LIFETIME', features: ['whatsapp', 'ai'], maxUsers: 5 });
    expect(check.payload.exp - check.payload.iat).toBe(30 * 86_400);
    expect(r.body.update).toBeNull();
    const installs = await s.db.installation.findMany();
    expect(installs).toHaveLength(1);
    expect(installs[0]!.status).toEqual({ node: 'v22.12.0', platform: 'linux', uptime: 120 });
  });

  it('refuses unknown keys, a second installation beyond the limit, and accepts the same one again', async () => {
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody('DCL-AAAA-BBBB-CCCC-DDDD', inst1))).status).toBe(404);
    const second = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, randomUUID()));
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('installation_limit');
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1, '1.0.1'))).status).toBe(200);
    // Extra fields (e.g. patient counts) are not accepted into the stored status.
    const extra = await request(s.app)
      .post('/api/v1/licenses/check')
      .send({ ...checkBody(key, inst1), status: { ...checkBody(key, inst1).status, patients: 1200 } });
    expect(extra.status).toBe(200);
    const row = await s.db.installation.findFirstOrThrow({ where: { installationId: inst1 } });
    expect(JSON.stringify(row.status)).not.toContain('patients');
  });

  it('answers suspended and revoked licences explicitly', async () => {
    const noReason = await agent.post(`/api/v1/admin/licenses/${licenseId}/status`).set(ADMIN_HEADERS).send({ status: 'SUSPENDED' });
    expect(noReason.status).toBe(400);
    await agent.post(`/api/v1/admin/licenses/${licenseId}/status`).set(ADMIN_HEADERS).send({ status: 'SUSPENDED', reason: 'Impayé' }).expect(200);
    const r = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1));
    expect([r.status, r.body.code]).toEqual([403, 'suspended']);
    await agent.post(`/api/v1/admin/licenses/${licenseId}/status`).set(ADMIN_HEADERS).send({ status: 'ACTIVE' }).expect(200);
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1))).status).toBe(200);
  });

  it('publishes a signed release that eligible installations can download', async () => {
    const dir = path.join(s.storage, 'releases');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'dentclinic-1.2.0.tar.gz'), Buffer.alloc(2048, 7));
    writeFileSync(path.join(dir, 'dentclinic-1.2.0.tar.gz.sha256'), 'deadbeef  dentclinic-1.2.0.tar.gz\n');
    const list = await agent.get('/api/v1/admin/releases');
    expect(list.body.files).toEqual([{ fileName: 'dentclinic-1.2.0.tar.gz', size: 2048 }]);
    // A .sha256 that does not match (incomplete upload) blocks publication.
    const mismatch = await agent.post('/api/v1/admin/releases').set(ADMIN_HEADERS).send({ fileName: 'dentclinic-1.2.0.tar.gz', notes: 'x' });
    expect(mismatch.body.code).toBe('checksum');
    const { createHash } = await import('node:crypto');
    const sha = createHash('sha256').update(Buffer.alloc(2048, 7)).digest('hex');
    writeFileSync(path.join(dir, 'dentclinic-1.2.0.tar.gz.sha256'), `${sha}  dentclinic-1.2.0.tar.gz\n`);
    const pub = await agent.post('/api/v1/admin/releases').set(ADMIN_HEADERS).send({ fileName: 'dentclinic-1.2.0.tar.gz', notes: 'Corrections' });
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ version: '1.2.0', sha256: sha, size: 2048 });
    expect((await agent.post('/api/v1/admin/releases').set(ADMIN_HEADERS).send({ fileName: '../etc/passwd' })).status).toBe(400);

    const r = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1, '1.0.0'));
    expect(r.body.update.eligible).toBe(true);
    expect(verifyData(r.body.update.manifest, r.body.update.signature, s.keys.publicKey)).toBe(true);
    expect(JSON.parse(r.body.update.manifest)).toMatchObject({ version: '1.2.0', sha256: sha, size: 2048, notes: 'Corrections' });
    // Installations already on the latest version get no update.
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1, '1.2.0'))).body.update).toBeNull();

    const dl = await request(s.app)
      .get('/api/v1/releases/1.2.0/package')
      .set({ 'X-License-Key': key, 'X-Installation-Id': inst1 })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dl.status).toBe(200);
    expect((dl.body as Buffer).length).toBe(2048);
    const stranger = await request(s.app).get('/api/v1/releases/1.2.0/package').set({ 'X-License-Key': key, 'X-Installation-Id': randomUUID() });
    expect(stranger.status).toBe(403);
  });

  it('refuses updates published after the maintenance period', async () => {
    await agent
      .put(`/api/v1/admin/licenses/${licenseId}`)
      .set(ADMIN_HEADERS)
      .send({ plan: 'LIFETIME', features: ['whatsapp'], maxInstallations: 1, maintenanceUntil: '2020-01-01' })
      .expect(200);
    const r = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1, '1.0.0'));
    expect(r.body.update).toMatchObject({ eligible: false, reason: 'maintenance_expired' });
    const token = verifyLicenseToken(r.body.token, s.keys.publicKey);
    expect(token.ok && token.payload.features).toEqual(['whatsapp']);
    const dl = await request(s.app).get('/api/v1/releases/1.2.0/package').set({ 'X-License-Key': key, 'X-Installation-Id': inst1 });
    expect([dl.status, dl.body.code]).toEqual([403, 'maintenance_expired']);
  });

  it('frees a slot when an installation is deactivated, and refuses the deactivated one', async () => {
    const row = await s.db.installation.findFirstOrThrow({ where: { installationId: inst1 } });
    await agent.post(`/api/v1/admin/installations/${row.id}/deactivate`).set(ADMIN_HEADERS).expect(200);
    const again = await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, inst1));
    expect(again.body.code).toBe('installation_deactivated');
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, randomUUID()))).status).toBe(200);
  });

  it('invalidates the old key when a new one is generated, and revocation is final', async () => {
    const r = await agent.post(`/api/v1/admin/licenses/${licenseId}/regenerate-key`).set(ADMIN_HEADERS);
    expect(r.body.key).not.toBe(key);
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(key, randomUUID()))).status).toBe(404);
    await agent.post(`/api/v1/admin/licenses/${licenseId}/status`).set(ADMIN_HEADERS).send({ status: 'REVOKED', reason: 'Fin de contrat' }).expect(200);
    expect((await request(s.app).post('/api/v1/licenses/check').send(checkBody(r.body.key, randomUUID()))).body.code).toBe('revoked');
    expect((await agent.post(`/api/v1/admin/licenses/${licenseId}/status`).set(ADMIN_HEADERS).send({ status: 'ACTIVE' })).status).toBe(409);
  });

  it('keeps an audit trail and serves the admin page with a strict CSP', async () => {
    const actions = (await agent.get('/api/v1/admin/audit')).body.map((a: { action: string }) => a.action);
    for (const a of ['admin.setup', 'clinic.created', 'license.created', 'installation.activated', 'license.suspended', 'release.published', 'license.revoked', 'admin.login_failed']) {
      expect(actions).toContain(a);
    }
    const page = await request(s.app).get('/admin/');
    expect(page.status).toBe(200);
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(page.text).not.toMatch(/<script>(?!<\/script>)/);
  });
});
