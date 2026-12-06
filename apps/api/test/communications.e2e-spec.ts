import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import { addDaysIso, localIsoDate } from '@dentclinic/shared';
import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { MessagingService } from '../src/modules/communications/messaging.service.js';
import { Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

/**
 * A local stand-in for the Meta Graph API, used ONLY by the tests (WHATSAPP_GRAPH_URL).
 * Each request is recorded; responses are scripted per test so both success and the
 * provider's real error format are exercised.
 */
interface Recorded {
  method: string;
  url: string;
  auth: string | undefined;
  body: Record<string, unknown> | null;
}
type Reply = { status: number; body: unknown };

class FakeGraph {
  server!: Server;
  requests: Recorded[] = [];
  replies: Reply[] = [];
  private counter = 0;

  async start(): Promise<string> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v23.0`;
  }

  stop() {
    return new Promise<void>((r) => this.server.close(() => r()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    this.requests.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null });
    const scripted = this.replies.shift();
    let reply: Reply;
    if (scripted) reply = scripted;
    else if (req.method === 'GET') reply = { status: 200, body: { display_phone_number: '+213 550 00 00 00', verified_name: 'Cabinet El Amel', id: '1234567890' } };
    else reply = { status: 200, body: { messaging_product: 'whatsapp', contacts: [{ wa_id: '0' }], messages: [{ id: `wamid.TEST${++this.counter}` }] } };
    res.writeHead(reply.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  }

  lastSend() {
    return [...this.requests].reverse().find((r) => r.method === 'POST')!;
  }
}

const TOKEN = 'EAAG-test-access-token-0123456789';
const APP_SECRET = 'app-secret-for-tests-0123456789';
const tz = 'Africa/Algiers';
// Far enough ahead that the real clock is outside the 24 h reminder window.
const tomorrow = addDaysIso(localIsoDate(new Date(), tz), 3);

describe('WhatsApp, communications and notifications (e2e)', () => {
  const graph = new FakeGraph();
  let app: INestApplication;
  let admin: Client;
  let messaging: MessagingService;
  let branchId: string;
  let drId: string;
  let consenting: string;
  let noConsent: string;
  let roles: { id: string; key: string | null }[];

  const webhook = (payload: object, secret = APP_SECRET) => {
    const raw = JSON.stringify(payload);
    const sig = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
    return request(app.getHttpServer()).post('/api/v1/webhooks/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(raw);
  };
  const statusEvent = (id: string, status: string, extra: object = {}) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', statuses: [{ id, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: '213550112233', ...extra }] } }] }],
  });
  const inboundEvent = (id: string, from: string, text: string) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }],
  });

  async function staff(email: string, roleKey: string): Promise<Client> {
    const res = await admin.post('/users', {
      firstName: 'Test', lastName: roleKey, email, password: 'StaffPass2026', mustChangePassword: false, allBranches: true,
      roleIds: [roles.find((r) => r.key === roleKey)!.id],
    });
    expect(res.status).toBe(201);
    const c = new Client(app);
    expect((await c.post('/auth/login', { email, password: 'StaffPass2026' })).status).toBe(200);
    return c;
  }

  async function book(patientId: string, startTime: string, date = tomorrow) {
    const res = await admin.post('/appointments', { branchId, patientId, practitionerId: drId, date, startTime, durationMinutes: 30, reason: 'Douleur molaire' });
    expect(res.status).toBe(201);
    return res.body as { id: string; startAt: string };
  }

  beforeAll(async () => {
    const url = await graph.start();
    await resetDatabase();
    app = await createTestApp({ WHATSAPP_GRAPH_URL: url });
    messaging = app.get(MessagingService);
    admin = new Client(app);
    await admin.post('/setup', setupPayload());
    roles = (await admin.get('/roles')).body;
    branchId = (await admin.get('/branches')).body[0].id;
    drId = (await admin.post('/practitioners', { firstName: 'Samir', lastName: 'Meziane', branchIds: [branchId] })).body.id;
    consenting = (await admin.post('/patients', { firstName: 'Yacine', lastName: 'Bouzid', sex: 'MALE', phone: '0550 11 22 33', whatsappConsent: true, preferredLanguage: 'fr' })).body.id;
    noConsent = (await admin.post('/patients', { firstName: 'Amel', lastName: 'Kaci', sex: 'FEMALE', phone: '0661 44 55 66' })).body.id;
    expect(consenting && noConsent).toBeTruthy();
  });
  afterAll(async () => {
    await app.close();
    await graph.stop();
  });

  describe('settings', () => {
    it('is disabled by default and refuses manual sending', async () => {
      expect((await admin.get('/communications/status')).body).toEqual({ whatsappEnabled: false });
      const res = await admin.post('/communications/messages/text', { patientId: consenting, body: 'Bonjour' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('errors.whatsappDisabled');
    });

    it('refuses to enable WhatsApp without credentials', async () => {
      const res = await admin.put('/messaging/settings', { enabled: true });
      expect(res.status).toBe(400);
      expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(expect.arrayContaining(['phoneNumberId', 'accessToken', 'appSecret']));
    });

    it('stores secrets encrypted and never returns them', async () => {
      const res = await admin.put('/messaging/settings', {
        enabled: true, phoneNumberId: '1098765432', businessAccountId: '2233445566', accessToken: TOKEN, appSecret: APP_SECRET,
        remindersEnabled: true, reminderHoursBefore: 24, autoConfirmation: true, autoCancellation: true,
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ enabled: true, hasAccessToken: true, hasAppSecret: true, encryptionAvailable: true });
      expect(JSON.stringify(res.body)).not.toContain(TOKEN);
      expect(JSON.stringify(res.body)).not.toContain(APP_SECRET);
      expect(res.body.webhookVerifyToken).toMatch(/^[\w-]{20,}$/);
      expect(res.body.webhookUrl).toMatch(/\/api\/v1\/webhooks\/whatsapp$/);

      const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 1 });
      try {
        const row = await prisma.whatsappConfig.findUniqueOrThrow({ where: { id: 1 } });
        expect(row.accessTokenEnc).toMatch(/^v1\./);
        expect(row.accessTokenEnc).not.toContain(TOKEN);
        expect(row.appSecretEnc).not.toContain(APP_SECRET);
        const audit = await prisma.auditLog.findFirst({ where: { action: 'messaging.settings_updated' }, orderBy: { createdAt: 'desc' } });
        expect(JSON.stringify(audit?.metadata)).not.toContain(TOKEN);
      } finally {
        await prisma.$disconnect();
      }

      // An empty secret keeps the stored one.
      const again = await admin.put('/messaging/settings', { ...res.body, accessToken: '', appSecret: '' });
      expect(again.status).toBe(200);
      expect(again.body.hasAccessToken).toBe(true);
    });

    it('tests the connection against the provider and reports its real answer', async () => {
      const ok = await admin.post('/messaging/test');
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ ok: true, verifiedName: 'Cabinet El Amel' });
      const call = graph.requests.at(-1)!;
      expect(call.url).toBe('/v23.0/1098765432?fields=display_phone_number,verified_name');
      expect(call.auth).toBe(`Bearer ${TOKEN}`);

      graph.replies.push({ status: 401, body: { error: { message: 'Error validating access token: Session has expired.', type: 'OAuthException', code: 190 } } });
      const bad = await admin.post('/messaging/test');
      expect(bad.body).toEqual({ ok: false, displayPhone: null, verifiedName: null, message: 'Error validating access token: Session has expired.' });
      expect((await admin.get('/messaging/settings')).body.lastTest).toMatchObject({ ok: false, message: 'Error validating access token: Session has expired.' });
    });

    it('validates templates (placeholders, uniqueness, provider name)', async () => {
      const base = { purpose: 'APPOINTMENT_REMINDER', locale: 'fr', providerName: 'rappel_rdv', languageCode: 'fr', isActive: true };
      const mismatch = await admin.post('/messaging/templates', { ...base, body: 'Bonjour {{1}}, RDV le {{2}}', variables: ['patientFirstName'] });
      expect(mismatch.status).toBe(400);
      const badName = await admin.post('/messaging/templates', { ...base, providerName: 'Rappel RDV', body: 'Bonjour', variables: [] });
      expect(badName.status).toBe(400);
      const reminder = await admin.post('/messaging/templates', {
        ...base, body: 'Bonjour {{1}}, rappel de votre rendez-vous du {{2}} à {{3}} au {{4}}.', variables: ['patientFirstName', 'date', 'time', 'clinicName'],
      });
      expect(reminder.status).toBe(201);
      const dup = await admin.post('/messaging/templates', { ...base, body: 'X', variables: [] });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('errors.templateTaken');
      expect((await admin.post('/messaging/templates', { ...base, purpose: 'APPOINTMENT_CONFIRMATION', providerName: 'confirmation_rdv', body: 'Bonjour {{1}}, votre rendez-vous du {{2}} à {{3}} est enregistré.', variables: ['patientFirstName', 'date', 'time'] })).status).toBe(201);
      expect((await admin.post('/messaging/templates', { ...base, purpose: 'APPOINTMENT_CANCELLATION', providerName: 'annulation_rdv', body: 'Bonjour {{1}}, votre rendez-vous du {{2}} est annulé.', variables: ['patientFirstName', 'date'] })).status).toBe(201);
      expect((await admin.get('/messaging/templates')).body).toHaveLength(3);
    });
  });

  describe('automatic appointment messages', () => {
    let apptId: string;
    let reminderProviderId: string;

    it('sends a confirmation to a consenting patient, with no clinical content', async () => {
      const before = graph.requests.length;
      apptId = (await book(consenting, '10:00')).id;
      await messaging.processDue();
      const sends = graph.requests.slice(before).filter((r) => r.method === 'POST');
      expect(sends).toHaveLength(1);
      const body = sends[0]!.body as { to: string; type: string; template: { name: string; language: { code: string }; components: { parameters: { text: string }[] }[] } };
      expect(body).toMatchObject({ to: '213550112233', type: 'template', template: { name: 'confirmation_rdv', language: { code: 'fr' } } });
      const params = body.template.components[0]!.parameters.map((p) => p.text);
      expect(params[0]).toBe('Yacine');
      expect(params[2]).toBe('10:00');
      expect(JSON.stringify(body)).not.toContain('Douleur');

      const thread = (await admin.get(`/communications/messages?patientId=${consenting}`)).body;
      expect(thread.messages).toHaveLength(1);
      expect(thread.messages[0]).toMatchObject({ purpose: 'APPOINTMENT_CONFIRMATION', status: 'SENT', direction: 'OUTBOUND', channel: 'WHATSAPP' });
      expect(thread.whatsappConsent).toBe(true);
    });

    it('never messages a patient without consent', async () => {
      const before = graph.requests.length;
      const a = await book(noConsent, '11:00', addDaysIso(tomorrow, 3));
      await messaging.processDue(new Date(new Date(a.startAt).getTime() - 20 * 3_600_000));
      expect(graph.requests.length).toBe(before);
      expect((await admin.get(`/communications/messages?patientId=${noConsent}`)).body.messages).toHaveLength(0);
      const manual = await admin.post('/communications/messages/template', { patientId: noConsent, templateId: (await admin.get('/messaging/templates')).body[0].id });
      expect(manual.status).toBe(409);
      expect(manual.body.code).toBe('errors.whatsappNoConsent');
    });

    it('queues the reminder once within the reminder window and sends it', async () => {
      const appt = (await admin.get(`/appointments/${apptId}`)).body;
      const at = new Date(new Date(appt.startAt).getTime() - 20 * 3_600_000);
      const first = await messaging.processDue(at);
      expect(first.remindersQueued).toBe(1);
      expect(first.sent).toBe(1);
      const second = await messaging.processDue(at);
      expect(second.remindersQueued).toBe(0);
      const sent = graph.lastSend().body as { template: { name: string } };
      expect(sent.template.name).toBe('rappel_rdv');
      const thread = (await admin.get(`/communications/messages?patientId=${consenting}`)).body;
      const reminder = thread.messages.find((m: { purpose: string }) => m.purpose === 'APPOINTMENT_REMINDER');
      expect(reminder.status).toBe('SENT');
      expect(reminder.body).toContain('Cabinet Dentaire El Amel');
      const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 1 });
      reminderProviderId = (await prisma.message.findUniqueOrThrow({ where: { id: reminder.id } })).providerMessageId!;
      await prisma.$disconnect();
      expect(reminderProviderId).toMatch(/^wamid\.TEST/);
    });

    it('applies delivery statuses from signed webhooks, never backwards', async () => {
      expect((await webhook(statusEvent(reminderProviderId, 'read'))).status).toBe(200);
      expect((await webhook(statusEvent(reminderProviderId, 'delivered'))).status).toBe(200);
      const thread = (await admin.get(`/communications/messages?patientId=${consenting}`)).body;
      const reminder = thread.messages.find((m: { purpose: string }) => m.purpose === 'APPOINTMENT_REMINDER');
      expect(reminder.status).toBe('READ');
      expect(reminder.readAt).toBeTruthy();
      expect(reminder.deliveredAt).toBeTruthy();
    });

    it('cancels a queued reminder when the appointment is rescheduled', async () => {
      const a = await book(consenting, '15:00');
      await messaging.processDue(); // confirmation
      const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 1 });
      try {
        const queued = await messaging.queueAppointmentMessage(a.id, 'APPOINTMENT_REMINDER');
        expect(queued?.status).toBe('QUEUED');
        const moved = await admin.put(`/appointments/${a.id}`, { branchId, patientId: consenting, practitionerId: drId, date: tomorrow, startTime: '16:00', durationMinutes: 30 });
        expect(moved.status).toBe(200);
        const before = graph.requests.length;
        const r = await messaging.processDue();
        expect(r.cancelled).toBeGreaterThanOrEqual(1);
        expect(graph.requests.length).toBe(before);
        const row = await prisma.message.findUniqueOrThrow({ where: { id: queued!.id } });
        expect(row).toMatchObject({ status: 'CANCELLED', errorCode: 'obsolete' });
      } finally {
        await prisma.$disconnect();
      }

      // Cancellation notice
      const before = graph.requests.length;
      expect((await admin.post(`/appointments/${a.id}/cancel`, { status: 'CANCELLED', cancelReason: 'Empêchement' })).status).toBe(201);
      await messaging.processDue();
      const sends = graph.requests.slice(before).filter((x) => x.method === 'POST');
      expect(sends).toHaveLength(1);
      expect((sends[0]!.body as { template: { name: string } }).template.name).toBe('annulation_rdv');
      expect(JSON.stringify(sends[0]!.body)).not.toContain('Empêchement');
    });

    it('retries temporary provider errors, then fails with the provider message and notifies staff', async () => {
      const a = await book(consenting, '17:00');
      graph.replies.push({ status: 503, body: { error: { message: 'Service temporarily unavailable', code: 2 } } });
      const r1 = await messaging.processDue();
      expect(r1.retried).toBe(1);
      const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 1 });
      try {
        const m = await prisma.message.findFirstOrThrow({ where: { appointmentId: a.id, purpose: 'APPOINTMENT_CONFIRMATION' } });
        expect(m).toMatchObject({ status: 'QUEUED', attempts: 1, errorCode: '2' });
        expect(m.scheduledAt!.getTime()).toBeGreaterThan(Date.now());
        graph.replies.push({ status: 400, body: { error: { message: '(#131026) Message undeliverable', code: 131026 } } });
        const r2 = await messaging.processDue(new Date(m.scheduledAt!.getTime() + 1000));
        expect(r2.failed).toBe(1);
        const failed = await prisma.message.findUniqueOrThrow({ where: { id: m.id } });
        expect(failed).toMatchObject({ status: 'FAILED', errorCode: '131026', errorMessage: '(#131026) Message undeliverable', attempts: 2 });
      } finally {
        await prisma.$disconnect();
      }
      const notes = (await admin.get('/notifications')).body;
      expect(notes.items.some((n: { type: string }) => n.type === 'MESSAGE_FAILED')).toBe(true);
    });
  });

  describe('inbound messages and the 24-hour window', () => {
    it('refuses free text before the patient writes', async () => {
      const res = await admin.post('/communications/messages/text', { patientId: consenting, body: 'Bonjour' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('errors.whatsappWindowClosed');
    });

    it('rejects unsigned or badly signed webhooks', async () => {
      const unsigned = await request(app.getHttpServer()).post('/api/v1/webhooks/whatsapp').send(inboundEvent('wamid.IN0', '213550112233', 'x'));
      expect(unsigned.status).toBe(401);
      expect((await webhook(inboundEvent('wamid.IN0', '213550112233', 'x'), 'wrong-secret')).status).toBe(401);
    });

    it('stores an inbound message, matches the patient and notifies staff (duplicates ignored)', async () => {
      await admin.post('/notifications/read-all');
      expect((await webhook(inboundEvent('wamid.IN1', '213550112233', 'Je confirme ma présence'))).status).toBe(200);
      expect((await webhook(inboundEvent('wamid.IN1', '213550112233', 'Je confirme ma présence'))).status).toBe(200);
      const thread = (await admin.get(`/communications/messages?patientId=${consenting}`)).body;
      const inbound = thread.messages.filter((m: { direction: string }) => m.direction === 'INBOUND');
      expect(inbound).toHaveLength(1);
      expect(inbound[0]).toMatchObject({ body: 'Je confirme ma présence', status: 'RECEIVED' });
      expect(thread.windowOpen).toBe(true);

      const notes = (await admin.get('/notifications?unreadOnly=true')).body;
      expect(notes.unread).toBe(1);
      expect(notes.items[0]).toMatchObject({ type: 'MESSAGE_RECEIVED', link: `/communications?patient=${consenting}` });
      expect((await admin.post(`/notifications/${notes.items[0].id}/read`)).status).toBe(204);
      expect((await admin.get('/notifications?unreadOnly=true')).body.unread).toBe(0);

      const conv = (await admin.get('/communications/conversations')).body;
      expect(conv.items[0]).toMatchObject({ patientId: consenting, awaitingReply: 1 });
    });

    it('sends free text inside the window', async () => {
      const res = await admin.post('/communications/messages/text', { patientId: consenting, body: 'Merci, à demain.' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'SENT', direction: 'OUTBOUND', body: 'Merci, à demain.' });
      expect(graph.lastSend().body).toMatchObject({ type: 'text', to: '213550112233', text: { body: 'Merci, à demain.' } });
      expect((await admin.get('/communications/conversations')).body.items[0].awaitingReply).toBe(0);
    });

    it('keeps messages from unknown numbers as their own conversation', async () => {
      await webhook(inboundEvent('wamid.IN2', '213770000001', 'Bonjour, vous êtes ouverts samedi ?'));
      const thread = (await admin.get('/communications/messages?phone=%2B213770000001')).body;
      expect(thread.messages).toHaveLength(1);
      expect(thread.messages[0].patientId).toBeNull();
      expect((await admin.get('/communications/conversations?search=0770000001')).body.items[0]).toMatchObject({ patientId: null, phone: '+213770000001' });
    });

    it('logs phone and in-person contacts without calling the provider', async () => {
      const before = graph.requests.length;
      const res = await admin.post('/communications/logs', { patientId: noConsent, channel: 'PHONE', direction: 'OUTBOUND', body: 'Appel pour décaler le rendez-vous' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'LOGGED', channel: 'PHONE' });
      expect(graph.requests.length).toBe(before);
    });
  });

  describe('webhook verification and permissions', () => {
    it('answers the subscription handshake only with the right verify token', async () => {
      const token = (await admin.get('/messaging/settings')).body.webhookVerifyToken;
      const ok = await request(app.getHttpServer()).get('/api/v1/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '1158201444' });
      expect(ok.status).toBe(200);
      expect(ok.text).toBe('1158201444');
      const bad = await request(app.getHttpServer()).get('/api/v1/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '1' });
      expect(bad.status).toBe(403);
    });

    it('limits settings to administrators and sending to front-desk roles', async () => {
      const reception = await staff('reception@elamel.dz', 'RECEPTIONIST');
      expect((await reception.get('/messaging/settings')).status).toBe(403);
      expect((await reception.get('/communications/conversations')).status).toBe(200);
      expect((await reception.post('/communications/logs', { patientId: consenting, channel: 'IN_PERSON', direction: 'INBOUND', body: 'Passage à l’accueil' })).status).toBe(201);

      const dentist = await staff('dentist@elamel.dz', 'DENTIST');
      expect((await dentist.get('/communications/conversations')).status).toBe(200);
      expect((await dentist.post('/communications/messages/text', { patientId: consenting, body: 'x' })).status).toBe(403);

      const accountant = await staff('accounts@elamel.dz', 'ACCOUNTANT');
      expect((await accountant.get('/communications/conversations')).status).toBe(403);
      expect((await accountant.get('/notifications')).status).toBe(200);
    });

    it('reports messaging figures on the dashboard', async () => {
      const today = localIsoDate(new Date(), tz);
      const res = await admin.get(`/dashboard/summary?from=${today}&to=${today}`);
      expect(res.status).toBe(200);
      expect(res.body.messaging).toMatchObject({ enabled: true, failed: 1, received: 2 });
      expect(res.body.messaging.sent).toBeGreaterThanOrEqual(4);
      expect(res.body.messaging.read).toBe(1);
    });
  });
});
