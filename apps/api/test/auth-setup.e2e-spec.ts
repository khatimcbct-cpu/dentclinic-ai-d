import type { INestApplication } from '@nestjs/common';
import { ADMIN, Client, createTestApp, resetDatabase, setupPayload } from './helpers.js';

describe('Setup and authentication (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('reports that setup is required on a fresh installation', async () => {
    const res = await new Client(app).get('/setup/status');
    expect(res.body).toEqual({ setupRequired: true });
  });

  it('rejects the setup without the correct one-time token', async () => {
    const res = await new Client(app).post('/setup', setupPayload({ setupToken: 'wrong-token-wrong-token-1234' }));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('errors.invalidSetupToken');
  });

  const admin = () => new Client(app);
  let adminClient: Client;

  it('creates the clinic, main branch and Super Administrator, and signs in', async () => {
    adminClient = admin();
    const res = await adminClient.post('/setup', setupPayload());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: ADMIN.email, isSuperAdmin: true, allBranches: true, mustChangePassword: false });
    expect(res.body.permissions).toContain('audit.view');
    const cookies = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cookies).toMatch(/dc_session=[^;]+;.*HttpOnly/);
    expect(cookies).toMatch(/SameSite=Lax/);

    const settings = await adminClient.get('/settings');
    expect(settings.body).toMatchObject({ name: 'Cabinet Dentaire El Amel', phone: '+213550123456', timezone: 'Africa/Algiers', currency: 'DZD' });
    const branches = await adminClient.get('/branches');
    expect(branches.body).toHaveLength(1);
    expect(branches.body[0]).toMatchObject({ code: 'MAIN', isMain: true });
  });

  it('cannot be run twice', async () => {
    const res = await new Client(app).post('/setup', setupPayload());
    expect(res.status).toBe(409);
    expect((await new Client(app).get('/setup/status')).body).toEqual({ setupRequired: false });
  });

  it('requires a session for protected routes', async () => {
    const res = await new Client(app).get('/users');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('errors.unauthenticated');
  });

  it('rejects state-changing requests without the CSRF token', async () => {
    const res = await adminClient.post('/auth/logout', undefined, { csrf: false });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('errors.csrf');
  });

  it('rejects invalid credentials without revealing whether the e-mail exists', async () => {
    const unknown = await new Client(app).post('/auth/login', { email: 'nobody@example.dz', password: 'whatever123' });
    const wrong = await new Client(app).post('/auth/login', { email: ADMIN.email, password: 'wrong-password1' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.code).toBe('errors.invalidCredentials');
    expect(wrong.body.code).toBe('errors.invalidCredentials');
  });

  it('logs in, lists sessions, and logs out (session revoked server-side)', async () => {
    const c = new Client(app);
    const login = await c.post('/auth/login', { email: ADMIN.email.toUpperCase(), password: ADMIN.password });
    expect(login.status).toBe(200);
    const sessions = await c.get('/auth/sessions');
    expect(sessions.body.length).toBeGreaterThanOrEqual(2);
    expect(sessions.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const sessionCookie = (login.headers['set-cookie'] as unknown as string[]).find((h) => h.startsWith('dc_session='))!;
    expect((await c.post('/auth/logout')).status).toBe(204);
    // Replaying the old cookie must fail.
    const replay = await new Client(app).send('get', '/auth/me').catch(() => null);
    expect(replay?.status).toBe(401);
    const supertest = (await import('supertest')).default;
    const res = await supertest(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', sessionCookie.split(';')[0]!);
    expect(res.status).toBe(401);
  });

  it('locks the account after repeated failed attempts', async () => {
    // Create a dedicated user to lock.
    const roles = await adminClient.get('/roles');
    const receptionist = roles.body.find((r: { key: string }) => r.key === 'RECEPTIONIST');
    await adminClient.post('/users', {
      firstName: 'Lina', lastName: 'Test', email: 'lock@example.dz', password: 'LockTest2026', roleIds: [receptionist.id], allBranches: true, mustChangePassword: false,
    });
    for (let i = 0; i < 5; i++) {
      await new Client(app).post('/auth/login', { email: 'lock@example.dz', password: 'bad-password-1' });
    }
    const res = await new Client(app).post('/auth/login', { email: 'lock@example.dz', password: 'LockTest2026' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('errors.accountLocked');
  });

  it('serves public endpoints without a session', async () => {
    const c = new Client(app);
    expect((await c.get('/health')).body).toMatchObject({ status: 'ok', database: 'up' });
    expect((await c.get('/reference/wilayas')).body).toHaveLength(58);
    expect((await c.get('/settings/public')).body).toEqual({ name: 'Cabinet Dentaire El Amel', defaultLocale: 'fr' });
  });
});
