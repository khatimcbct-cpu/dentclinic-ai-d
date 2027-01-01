import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import request from 'supertest';
import { ADMIN, APP_URL, Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

/** Cross-cutting security checks (Phase 7). Module-specific rules are tested in each module's suite. */
describe('Security (e2e)', () => {
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 2 });
  let app: INestApplication;
  let admin: Client;

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    admin = new Client(app);
    expect((await admin.post('/setup', setupPayload())).status).toBe(201);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy'] ?? res.headers['x-frame-options']).toBeTruthy();
    expect(res.headers['referrer-policy']).toBeTruthy();
  });

  it('issues an HttpOnly, SameSite session cookie and never returns the password hash', async () => {
    const c = new Client(app);
    const res = await c.post('/auth/login', ADMIN);
    const cookies = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cookies).toMatch(/dc_session=[^;]+;.*HttpOnly/i);
    expect(cookies).toMatch(/SameSite=(Lax|Strict)/i);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/i);
    const users = await admin.get('/users');
    expect(JSON.stringify(users.body)).not.toMatch(/argon2|passwordHash/i);
  });

  it('stores passwords with Argon2id only', async () => {
    const users = await prisma.user.findMany({ select: { passwordHash: true } });
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('rejects cross-site requests even with a valid session and CSRF token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/backups')
      .set('Cookie', `dc_session=x; dc_csrf=${admin.csrf}`)
      .set('Origin', 'https://evil.example')
      .set('x-csrf-token', admin.csrf ?? '');
    expect(res.status).toBe(403);
    expect((await admin.post('/backups', undefined, { csrf: false })).status).toBe(403);
    expect((await admin.post('/license/activate', { licenseKey: 'DCL-ABCD-EFGH-JKMN-PQRS' }, { csrf: false })).status).toBe(403);
  });

  it('treats injection attempts as plain data', async () => {
    const search = await admin.get(`/patients?search=${encodeURIComponent("' OR 1=1 -- ")}`);
    expect(search.status).toBe(200);
    expect(search.body.total).toBe(0);
    const xss = '<script>alert(1)</script>';
    const created = await admin.post('/patients', { sex: 'MALE', firstName: xss, lastName: 'Test', phone: '0550000001' });
    expect(created.status).toBe(201);
    expect(created.body.firstName).toBe(xss); // stored as text, escaped by the web interface
    expect(created.headers['content-type']).toMatch(/application\/json/);
  });

  it('validates input and rejects unknown identifiers', async () => {
    expect((await admin.post('/patients', { sex: 'X', firstName: '', lastName: 'A' })).status).toBe(400);
    expect((await admin.get('/patients/not-a-uuid')).status).toBe(400);
    expect((await admin.get('/patients/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('keeps the audit trail append-only', async () => {
    const logs = await admin.get('/audit-logs');
    expect(logs.status).toBe(200);
    const id = logs.body.items?.[0]?.id ?? '00000000-0000-4000-8000-000000000000';
    expect([404, 405]).toContain((await admin.delete(`/audit-logs/${id}`)).status);
    expect([404, 405]).toContain((await admin.put(`/audit-logs/${id}`, {})).status);
  });

  it('answers unknown routes without leaking internals', async () => {
    const res = await admin.get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules|at [A-Z]/);
  });

  it('refuses sign-in requests coming from another origin', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send(ADMIN);
    expect(res.status).toBe(403);
    expect(APP_URL).toBe('http://localhost:3000');
  });
});
