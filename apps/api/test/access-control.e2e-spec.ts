import type { INestApplication } from '@nestjs/common';
import { ADMIN, Client, createTestApp, resetDatabase, setupPayload } from './helpers.js';

interface Role { id: string; key: string | null; name: string; permissions: string[] }

describe('Users, roles, settings and access control (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let roles: Role[];
  const roleId = (key: string) => roles.find((r) => r.key === key)!.id;

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    admin = new Client(app);
    await admin.post('/setup', setupPayload());
    roles = (await admin.get('/roles')).body;
  });
  afterAll(async () => {
    await app.close();
  });

  it('seeds the seven system roles; SUPER_ADMIN is not editable', async () => {
    expect(roles.map((r) => r.key).sort()).toEqual(
      ['ACCOUNTANT', 'BRANCH_MANAGER', 'CLINIC_ADMIN', 'DENTIST', 'MARKETING_MANAGER', 'RECEPTIONIST', 'SUPER_ADMIN'],
    );
    const res = await admin.put(`/roles/${roleId('SUPER_ADMIN')}`, { name: 'X Admin', permissions: [] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('errors.systemRoleLocked');
  });

  let receptionistId: string;

  it('creates a receptionist who must change the temporary password', async () => {
    const res = await admin.post('/users', {
      firstName: 'Amina', lastName: 'Benali', email: 'amina@example.dz', phone: '0661 23 45 67',
      password: 'Temporary2026', roleIds: [roleId('RECEPTIONIST')], allBranches: true,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ phone: '+213661234567', mustChangePassword: true, isActive: true });
    receptionistId = res.body.id;

    const dup = await admin.post('/users', {
      firstName: 'A', lastName: 'B', email: 'AMINA@example.dz', password: 'Temporary2026', roleIds: [roleId('RECEPTIONIST')], allBranches: true,
    });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('errors.emailTaken');
  });

  it('enforces the password change, then the receptionist permissions', async () => {
    const r = new Client(app);
    await r.post('/auth/login', { email: 'amina@example.dz', password: 'Temporary2026' });
    const blocked = await r.get('/dashboard/summary?from=2026-12-01&to=2026-12-05');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('errors.passwordChangeRequired');

    const wrong = await r.post('/auth/change-password', { currentPassword: 'nope', newPassword: 'NewSecret2026' });
    expect(wrong.body.code).toBe('errors.currentPasswordWrong');
    expect((await r.post('/auth/change-password', { currentPassword: 'Temporary2026', newPassword: 'NewSecret2026' })).status).toBe(204);

    expect((await r.get('/dashboard/summary?from=2026-12-01&to=2026-12-05')).status).toBe(200);
    for (const path of ['/users', '/roles', '/settings', '/audit-logs']) {
      const res = await r.get(path);
      expect(res.status, path).toBe(403);
      expect(res.body.code).toBe('errors.forbidden');
    }
  });

  it('prevents a clinic administrator from escalating to Super Administrator', async () => {
    await admin.post('/users', {
      firstName: 'Samir', lastName: 'Admin', email: 'samir@example.dz', password: 'ClinicAdm2026',
      roleIds: [roleId('CLINIC_ADMIN')], allBranches: true, mustChangePassword: false,
    });
    const ca = new Client(app);
    await ca.post('/auth/login', { email: 'samir@example.dz', password: 'ClinicAdm2026' });
    const res = await ca.post('/users', {
      firstName: 'Evil', lastName: 'User', email: 'evil@example.dz', password: 'EvilUser2026',
      roleIds: [roleId('SUPER_ADMIN')], allBranches: true,
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('errors.superAdminOnly');

    const users = (await ca.get('/users')).body.items as { id: string; email: string }[];
    const superAdmin = users.find((u) => u.email === ADMIN.email)!;
    const deactivate = await ca.post(`/users/${superAdmin.id}/deactivate`);
    expect(deactivate.status).toBe(403);
  });

  it('protects the last Super Administrator and self-modification', async () => {
    const me = (await admin.get('/auth/me')).body;
    const res = await admin.post(`/users/${me.id}/deactivate`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('errors.cannotModifySelf');
  });

  it('deactivating a user revokes their sessions immediately', async () => {
    const r = new Client(app);
    await r.post('/auth/login', { email: 'amina@example.dz', password: 'NewSecret2026' });
    expect((await r.get('/auth/me')).status).toBe(200);
    expect((await admin.post(`/users/${receptionistId}/deactivate`)).body.isActive).toBe(false);
    expect((await r.get('/auth/me')).status).toBe(401);
    const login = await new Client(app).post('/auth/login', { email: 'amina@example.dz', password: 'NewSecret2026' });
    expect(login.body.code).toBe('errors.accountInactive');
    expect((await admin.post(`/users/${receptionistId}/activate`)).body.isActive).toBe(true);
  });

  it('manages custom roles and applies permission changes immediately', async () => {
    const created = await admin.post('/roles', { name: 'Assistante dentaire', description: 'Assistance au fauteuil', permissions: ['dashboard.view'] });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ isSystem: false, permissions: ['dashboard.view'] });

    const bad = await admin.post('/roles', { name: 'Bad', permissions: ['patients.delete_everything'] });
    expect(bad.status).toBe(400);

    // Grant users.view to receptionists: effective on the next request.
    const recRole = roles.find((x) => x.key === 'RECEPTIONIST')!;
    await admin.put(`/roles/${recRole.id}`, { name: recRole.name, permissions: [...recRole.permissions, 'users.view'] });
    const r = new Client(app);
    await r.post('/auth/login', { email: 'amina@example.dz', password: 'NewSecret2026' });
    expect((await r.get('/users')).status).toBe(200);

    const assigned = await admin.post('/users', {
      firstName: 'Nour', lastName: 'Assist', email: 'nour@example.dz', password: 'Assistant2026', roleIds: [created.body.id], allBranches: true,
    });
    expect(assigned.status).toBe(201);
    expect((await admin.delete(`/roles/${created.body.id}`)).body.code).toBe('errors.roleInUse');
    expect((await admin.delete(`/roles/${roleId('DENTIST')}`)).body.code).toBe('errors.systemRoleLocked');
  });

  it('validates and audits clinic settings updates', async () => {
    const current = (await admin.get('/settings')).body;
    const { installationId: _i, updatedAt: _u, ...settings } = current;
    const invalid = await admin.put('/settings', { ...settings, phone: '12345' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.issues[0]).toEqual({ path: 'phone', message: 'errors.invalidPhone' });

    const ok = await admin.put('/settings', { ...settings, nif: '000016001234567', rc: '16/00-1234567B21', sessionIdleMinutes: 30 });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ nif: '000016001234567', sessionIdleMinutes: 30 });

    const audit = await admin.get('/audit-logs?action=settings');
    expect(audit.body.items[0]).toMatchObject({ action: 'settings.updated', actor: { name: 'Karim Haddad' } });
    expect(audit.body.items[0].metadata.changed).toEqual(expect.arrayContaining(['nif', 'rc', 'sessionIdleMinutes']));
  });

  it('scopes branch managers to their branches', async () => {
    const b = await admin.post('/branches', { name: 'Cabinet Oran', code: 'ORAN', phone: '041 23 45 67', wilayaCode: 31 });
    expect(b.status).toBe(201);
    const dup = await admin.post('/branches', { name: 'Autre', code: 'oran' });
    expect(dup.body.code).toBe('errors.branchCodeTaken');

    await admin.post('/users', {
      firstName: 'Yacine', lastName: 'Manager', email: 'yacine@example.dz', password: 'Manager2026x',
      roleIds: [roleId('BRANCH_MANAGER')], branchIds: [b.body.id], mustChangePassword: false,
    });
    const m = new Client(app);
    await m.post('/auth/login', { email: 'yacine@example.dz', password: 'Manager2026x' });
    const visible = (await m.get('/branches')).body as { code: string }[];
    expect(visible.map((x) => x.code)).toEqual(['ORAN']);
    const users = (await m.get('/users')).body.items as { email: string }[];
    expect(users.map((u) => u.email)).toEqual(['yacine@example.dz']);

    const main = (await admin.get('/branches')).body.find((x: { isMain: boolean }) => x.isMain);
    const outside = await m.get(`/dashboard/summary?from=2026-12-01&to=2026-12-05&branchId=${main.id}`);
    expect(outside.status).toBe(403);

    expect((await admin.delete(`/branches/${main.id}`)).body.code).toBe('errors.mainBranchLocked');
  });

  it('returns a dashboard summary built from real data', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());
    const res = await admin.get(`/dashboard/summary?from=${today}&to=${today}`);
    expect(res.status).toBe(200);
    expect(res.body.system.activeUsers).toBeGreaterThanOrEqual(5);
    expect(res.body.system.logins).toBeGreaterThanOrEqual(4);
    expect(res.body.loginActivity).toHaveLength(1);
    const available = res.body.modules.filter((m: { available: boolean }) => m.available).map((m: { module: string }) => m.module);
    expect(available).toEqual(['patients', 'appointments', 'whatsapp', 'aiReceptionist', 'followUps', 'telephony', 'marketing', 'finance', 'analytics']);
    expect(res.body.modules.every((m: { available: boolean }) => m.available)).toBe(true);
    expect(res.body.setupChecklist.find((c: { key: string }) => c.key === 'taxIdentifiers').done).toBe(true);

    const invalid = await admin.get('/dashboard/summary?from=2026-12-05&to=2026-12-01');
    expect(invalid.status).toBe(400);
  });
});
