import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import type { LicensePayload } from '@dentclinic/shared';
import { generateSigningKeyPair, signData, signLicenseToken } from '@dentclinic/shared/license-token';
import { LicenseService } from '../src/modules/license/license.service.js';
import { MaintenanceService } from '../src/modules/license/maintenance.service.js';
import { ADMIN, Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

/**
 * Stand-in for the provider's licence server (apps/license-server has its own e2e suite):
 * it signs tokens with a test key, and can refuse or be unreachable on demand.
 */
class FakeLicenseServer {
  readonly keys = generateSigningKeyPair();
  mode: 'ok' | 'down' | 'not_found' | 'revoked' = 'ok';
  features: LicensePayload['features'] = ['whatsapp'];
  maxUsers: number | null = 2;
  requests: { body: Record<string, unknown> }[] = [];
  private server: Server | null = null;
  url = '';

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        if (this.mode === 'down') {
          req.socket.destroy();
          return;
        }
        const body = JSON.parse(raw || '{}') as { installationId: string; licenseKey: string };
        this.requests.push({ body });
        const send = (status: number, json: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(json));
        };
        if (this.mode === 'not_found') return send(404, { code: 'license_not_found', message: 'Unknown licence key.' });
        if (this.mode === 'revoked') return send(403, { code: 'revoked', message: 'Revoked' });
        const iat = Math.floor(Date.now() / 1000);
        const token = signLicenseToken(
          {
            v: 1,
            lid: 'lic-test',
            inst: body.installationId,
            clinic: 'Cabinet Dentaire El Amel',
            plan: 'LIFETIME',
            features: this.features,
            maxUsers: this.maxUsers,
            maxBranches: 1,
            expiresAt: null,
            maintenanceUntil: '2099-01-01T00:00:00.000Z',
            iat,
            exp: iat + 30 * 86_400,
          },
          this.keys.privateKeyPem,
        );
        const manifest = JSON.stringify({ version: '9.0.0', publishedAt: new Date().toISOString(), sha256: 'a'.repeat(64), size: 1000, notes: 'Test' });
        send(200, { token, update: { manifest, signature: signData(manifest, this.keys.privateKeyPem), eligible: true, reason: null } });
      });
    });
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => this.server?.close(() => r()));
  }
}

const KEY = 'DCL-ABCD-EFGH-JKMN-PQRS';

describe('Phase 7: licence, backups, updates (e2e)', () => {
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 2 });
  const fake = new FakeLicenseServer();
  const storage = mkdtempSync(path.join(os.tmpdir(), 'dc-phase7-'));
  let app: INestApplication;
  let admin: Client;
  let license: LicenseService;
  let receptionRole: string;

  beforeAll(async () => {
    await fake.start();
    await resetDatabase();
    app = await createTestApp({ LICENSE_SERVER_URL: fake.url, LICENSE_PUBLIC_KEY: fake.keys.publicKey, STORAGE_DIR: storage });
    license = app.get(LicenseService);
    admin = new Client(app);
    expect((await admin.post('/setup', setupPayload())).status).toBe(201);
    receptionRole = (await admin.get('/roles')).body.find((r: { key: string }) => r.key === 'RECEPTIONIST').id;
    await license.reload();
  });

  afterAll(async () => {
    await app.close();
    await fake.stop();
    await prisma.$disconnect();
  });

  const setState = async (key: string, value: string | null) => {
    if (value === null) await prisma.systemState.deleteMany({ where: { key } });
    else await prisma.systemState.upsert({ where: { key }, create: { key, value }, update: { value } });
    await license.reload();
  };

  describe('licence', () => {
    it('starts a 30-day trial with every option', async () => {
      const res = await admin.get('/license');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ mode: 'TRIAL', configured: true, license: null, features: ['whatsapp', 'ai', 'telephony', 'marketing'] });
      const days = (new Date(res.body.trialEndsAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThanOrEqual(30);
    });

    it('validates the key format and stores nothing when the server refuses or is unreachable', async () => {
      expect((await admin.post('/license/activate', { licenseKey: 'hello' })).status).toBe(400);
      fake.mode = 'not_found';
      const refused = await admin.post('/license/activate', { licenseKey: KEY });
      expect([refused.status, refused.body.code]).toEqual([400, 'errors.licenseRejected']);
      fake.mode = 'down';
      const down = await admin.post('/license/activate', { licenseKey: KEY });
      expect([down.status, down.body.code]).toEqual([502, 'errors.licenseServerUnreachable']);
      expect(await prisma.systemState.findUnique({ where: { key: 'license.key' } })).toBeNull();
      expect((await admin.get('/license')).body.mode).toBe('TRIAL');
    });

    it('activates a key: only technical data is sent, the key is stored encrypted', async () => {
      fake.mode = 'ok';
      fake.requests = [];
      const res = await admin.post('/license/activate', { licenseKey: KEY.toLowerCase() });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ mode: 'ACTIVE', features: ['whatsapp'], license: { clinic: 'Cabinet Dentaire El Amel', plan: 'LIFETIME', keyHint: 'PQRS', maxUsers: 2 } });
      const sent = fake.requests[0]!.body;
      expect(Object.keys(sent).sort()).toEqual(['host', 'installationId', 'licenseKey', 'status', 'version']);
      expect(Object.keys(sent['status'] as object).sort()).toEqual(['mode', 'node', 'platform', 'uptime']);
      expect(sent['host']).toBe('localhost');
      const stored = await prisma.systemState.findUniqueOrThrow({ where: { key: 'license.key' } });
      expect(stored.value).not.toContain('ABCD');
      const audit = await prisma.auditLog.findFirst({ where: { action: 'license.activated' } });
      expect(audit?.metadata).toEqual({ keyHint: 'PQRS' });
    });

    it('blocks changes on options the licence does not include, but not reading', async () => {
      expect((await admin.get('/campaigns')).status).toBe(200);
      const campaign = await admin.post('/campaigns', { name: 'Promo', templateId: '00000000-0000-0000-0000-000000000000' });
      expect([campaign.status, campaign.body.code]).toEqual([403, 'errors.licenseFeature']);
      const ai = await admin.put('/ai/settings', {});
      expect(ai.body.code).toBe('errors.licenseFeature');
      expect((await admin.get('/license/summary')).body).toMatchObject({ mode: 'ACTIVE', features: ['whatsapp'], maintenance: false });
    });

    it('enforces the user and branch limits of the licence', async () => {
      const user = (email: string) => ({
        firstName: 'Amina',
        lastName: 'Test',
        email,
        password: 'StaffPass2026',
        mustChangePassword: false,
        allBranches: true,
        branchIds: [],
        roleIds: [receptionRole],
      });
      expect((await admin.post('/users', user('amina@cabinet.dz'))).status).toBe(201);
      const third = await admin.post('/users', user('yasmine@cabinet.dz'));
      expect([third.status, third.body.code]).toEqual([403, 'errors.licenseUserLimit']);
      const branch = await admin.post('/branches', { name: 'Annexe', code: 'ANX', wilayaCode: 16, isActive: true });
      expect(branch.body.code).toBe('errors.licenseBranchLimit');
      expect((await admin.get('/license')).body.usage).toEqual({ users: 2, branches: 1 });
    });

    it('keeps working offline (grace) and reports the failure', async () => {
      fake.mode = 'down';
      const res = await admin.post('/license/check');
      expect(res.body.mode).toBe('GRACE');
      expect(res.body.lastError).toMatch(/unreachable/);
      expect((await admin.post('/patients', { sex: 'MALE', firstName: 'Omar', lastName: 'Kaci', phone: '0550111222' })).status).toBe(201);
      fake.mode = 'ok';
      expect((await admin.post('/license/check')).body.mode).toBe('ACTIVE');
    });

    it('goes read-only when the licence is revoked: records stay readable and exportable', async () => {
      fake.mode = 'revoked';
      const res = await admin.post('/license/check');
      expect(res.body).toMatchObject({ mode: 'READ_ONLY', reason: 'revoked', features: [] });
      expect(await prisma.auditLog.count({ where: { action: 'license.blocked' } })).toBe(1);

      const write = await admin.post('/patients', { sex: 'FEMALE', firstName: 'Sara', lastName: 'Ait', phone: '0550333444' });
      expect([write.status, write.body.code]).toEqual([403, 'errors.licenseReadOnly']);
      expect((await admin.get('/patients')).status).toBe(200);
      expect((await admin.get('/reports/export?dataset=patients&from=2027-01-01&to=2027-01-31&locale=fr')).status).toBe(200);
      // Sign-in, password change and backups stay possible.
      const again = new Client(app);
      expect((await again.post('/auth/login', ADMIN)).status).toBe(200);
      expect((await admin.post('/backups')).status).toBe(201);

      fake.mode = 'ok';
      expect((await admin.post('/license/check')).body.mode).toBe('ACTIVE');
    });

    it('ignores a forged token and ends the trial after 30 days', async () => {
      const other = generateSigningKeyPair();
      const settings = await prisma.clinicSettings.findUniqueOrThrow({ where: { id: 1 } });
      const forged = signLicenseToken(
        {
          v: 1, lid: 'x', inst: settings.installationId, clinic: 'X', plan: 'LIFETIME', features: ['whatsapp', 'ai', 'telephony', 'marketing'],
          maxUsers: null, maxBranches: null, expiresAt: null, maintenanceUntil: null, iat: 0, exp: 4_000_000_000,
        },
        other.privateKeyPem,
      );
      await setState('license.token', forged);
      await setState('license.trialStartedAt', new Date(Date.now() - 31 * 86_400_000).toISOString());
      const res = await admin.get('/license');
      expect(res.body).toMatchObject({ mode: 'READ_ONLY', reason: 'trial_over', license: null });
      // A valid check restores it.
      expect((await admin.post('/license/check')).body.mode).toBe('ACTIVE');
    });

    it('lets every user read the summary but only administrators manage the licence', async () => {
      const reception = new Client(app);
      expect((await reception.post('/auth/login', { email: 'amina@cabinet.dz', password: 'StaffPass2026' })).status).toBe(200);
      expect((await reception.get('/license/summary')).status).toBe(200);
      expect((await reception.get('/license')).status).toBe(403);
      expect((await reception.post('/license/check')).status).toBe(403);
      expect((await reception.get('/backups')).status).toBe(403);
    });

    it('refuses state-changing requests during maintenance', async () => {
      const m = app.get(MaintenanceService);
      m.begin('restore');
      try {
        const res = await admin.post('/patients', { sex: 'MALE', firstName: 'Nabil', lastName: 'Zerrouki', phone: '0550777888' });
        expect([res.status, res.body.code]).toEqual([503, 'errors.maintenance']);
        expect((await admin.get('/patients')).status).toBe(200);
        expect((await admin.get('/license/summary')).body.maintenance).toBe(true);
      } finally {
        m.end('restore');
      }
    });
  });

  describe('backups', () => {
    let name: string;

    it('creates a complete, importable SQL backup', async () => {
      await admin.post('/patients', { sex: 'FEMALE', firstName: "Né'ma \"L\"", lastName: 'بن علي', phone: '0550999000', notes: 'ligne 1\nligne 2 \\ fin' });
      const res = await admin.post('/backups');
      expect(res.status).toBe(201);
      name = res.body.name;
      expect(name).toMatch(/^dentclinic-manual-\d{8}-\d{6}\.sql\.gz$/);
      const sql = gunzipSync(readFileSync(path.join(storage, 'backups', name))).toString('utf8');
      expect(sql).toContain('CREATE TABLE `patients`');
      expect(sql).toContain('بن علي');
      expect(sql.trimEnd().endsWith('-- DentClinic dump complete')).toBe(true);
      const list = await admin.get('/backups');
      expect(list.body.backups.map((b: { name: string }) => b.name)).toContain(name);
      expect(list.body.autoDaily).toBe(true);
    });

    it('requires the password to download, and rejects other file names', async () => {
      const wrong = await admin.post(`/backups/${name}/download`, { password: 'nope' });
      expect([wrong.status, wrong.body.code]).toEqual([400, 'errors.currentPasswordWrong']);
      const ok = await admin.post(`/backups/${name}/download`, { password: ADMIN.password });
      expect(ok.status).toBe(200);
      expect(ok.headers['content-type']).toBe('application/gzip');
      expect((await admin.post('/backups/..%2F..%2Fconfig.env/download', { password: ADMIN.password })).status).toBe(400);
      expect((await admin.post('/backups/dentclinic-manual-20270101-000000.sql.gz/download', { password: ADMIN.password })).status).toBe(404);
      expect(await prisma.auditLog.count({ where: { action: 'backups.downloaded' } })).toBe(1);
    });

    it('restores a backup exactly, after a safety backup', async () => {
      const before = await prisma.patient.count();
      await admin.post('/patients', { sex: 'MALE', firstName: 'Après', lastName: 'Sauvegarde', phone: '0550121212' });
      expect(await prisma.patient.count()).toBe(before + 1);
      const res = await admin.post(`/backups/${name}/restore`, { password: ADMIN.password, confirm: true });
      expect(res.status).toBe(200);
      expect(res.body.safetyBackup).toMatch(/^dentclinic-pre-restore-/);
      expect(await prisma.patient.count()).toBe(before);
      const p = await prisma.patient.findFirstOrThrow({ where: { lastName: 'بن علي' } });
      expect(p.firstName).toBe("Né'ma \"L\"");
      expect(p.notes).toBe('ligne 1\nligne 2 \\ fin');
      expect(await prisma.auditLog.count({ where: { action: 'backups.restored' } })).toBe(1);
    });

    it('keeps restore for super administrators (no role has it by default)', async () => {
      const reception = new Client(app);
      await reception.post('/auth/login', { email: 'amina@cabinet.dz', password: 'StaffPass2026' });
      expect((await reception.post(`/backups/${name}/restore`, { password: 'StaffPass2026', confirm: true })).status).toBe(403);
      const clinicAdmin = await prisma.role.findFirstOrThrow({ where: { key: 'CLINIC_ADMIN' }, include: { permissions: { include: { permission: true } } } });
      const keys = clinicAdmin.permissions.map((p) => p.permission.key);
      expect(keys).toEqual(expect.arrayContaining(['system.license', 'system.backup']));
      expect(keys).not.toContain('system.restore');
      expect(keys).not.toContain('system.update');
    });

    it('deletes a backup', async () => {
      expect((await admin.delete(`/backups/${name}`)).status).toBe(204);
      expect((await admin.get('/backups')).body.backups.map((b: { name: string }) => b.name)).not.toContain(name);
    });
  });

  describe('updates', () => {
    it('shows the signed offer but refuses in-app installation outside a release package', async () => {
      await admin.post('/license/check');
      const res = await admin.get('/updates');
      expect(res.body).toMatchObject({ supported: false, unsupportedReason: 'development', available: { version: '9.0.0', eligible: true } });
      const install = await admin.post('/updates/install', { version: '9.0.0', password: ADMIN.password });
      expect([install.status, install.body.code]).toEqual([409, 'errors.updateNotSupported']);
    });

    it('ignores an update offer whose signature does not match', async () => {
      const other = generateSigningKeyPair();
      const manifest = JSON.stringify({ version: '9.9.9', publishedAt: new Date().toISOString(), sha256: 'b'.repeat(64), size: 10, notes: '' });
      await setState('license.update', JSON.stringify({ manifest, signature: signData(manifest, other.privateKeyPem), eligible: true, reason: null }));
      expect((await admin.get('/updates')).body.available).toBeNull();
    });
  });
});
