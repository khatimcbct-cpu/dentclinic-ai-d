import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import { addDaysIso, localIsoDate } from '@dentclinic/shared';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { MessagingService } from '../src/modules/communications/messaging.service.js';
import { signTelephonyEvent } from '../src/modules/telephony/signature.js';
import { FakeGraph } from './fake-graph.js';
import { Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

const APP_SECRET = 'app-secret-for-tests-0123456789';
const tz = 'Africa/Algiers';
const DAY = 86_400_000;
const inDays = (n: number) => addDaysIso(localIsoDate(new Date(), tz), n);

describe('Phase 5: follow-ups, marketing and telephony (e2e)', () => {
  const graph = new FakeGraph();
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 2 });
  let app: INestApplication;
  let admin: Client;
  let reception: Client;
  let marketer: Client;
  let receptionId: string;
  let messaging: MessagingService;
  let branchId: string;
  let drId: string;
  let roles: { id: string; key: string | null }[];
  const patients: Record<string, string> = {};

  async function staff(email: string, roleKey: string): Promise<{ client: Client; id: string }> {
    const res = await admin.post('/users', {
      firstName: 'Test', lastName: roleKey, email, password: 'StaffPass2026', mustChangePassword: false, allBranches: true,
      roleIds: [roles.find((r) => r.key === roleKey)!.id],
    });
    expect(res.status).toBe(201);
    const c = new Client(app);
    expect((await c.post('/auth/login', { email, password: 'StaffPass2026' })).status).toBe(200);
    return { client: c, id: res.body.id };
  }

  async function patient(key: string, body: object) {
    const res = await admin.post('/patients', { sex: 'MALE', ...body });
    expect(res.status).toBe(201);
    patients[key] = res.body.id;
    return res.body.id as string;
  }

  /** Books an appointment, then moves it to a past status directly (the API forbids back-dating). */
  async function pastAppointment(patientId: string, status: 'COMPLETED' | 'NO_SHOW', at: Date, typeId?: string) {
    const res = await admin.post('/appointments', { branchId, patientId, practitionerId: drId, date: inDays(20), startTime: '10:00', durationMinutes: 30, ...(typeId ? { typeId } : {}) });
    expect(res.status).toBe(201);
    await prisma.appointment.update({ where: { id: res.body.id }, data: { status, startAt: at, endAt: new Date(at.getTime() + 30 * 60_000), statusChangedAt: at } });
    return res.body.id as string;
  }

  const inbound = (id: string, from: string, text: string) => {
    const raw = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }],
    });
    const sig = `sha256=${createHmac('sha256', APP_SECRET).update(raw).digest('hex')}`;
    return request(app.getHttpServer()).post('/api/v1/webhooks/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(raw);
  };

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
    const r = await staff('reception@cabinet.dz', 'RECEPTIONIST');
    reception = r.client;
    receptionId = r.id;
    marketer = (await staff('marketing@cabinet.dz', 'MARKETING_MANAGER')).client;

    expect(
      (
        await admin.put('/messaging/settings', {
          enabled: true, phoneNumberId: '1098765432', businessAccountId: '2233445566', accessToken: 'EAAG-test-access-token-0123456789', appSecret: APP_SECRET,
        })
      ).status,
    ).toBe(200);
    await patient('consenting', { firstName: 'Yacine', lastName: 'Bouzid', phone: '0550 11 22 33', whatsappConsent: true });
    await patient('noConsent', { firstName: 'Amel', lastName: 'Kaci', sex: 'FEMALE', phone: '0661 44 55 66' });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await graph.stop();
  });

  describe('templates', () => {
    it('allows several MARKETING templates per language, with administrative variables only', async () => {
      const base = { purpose: 'MARKETING', locale: 'fr', languageCode: 'fr', isActive: true };
      const a = await admin.post('/messaging/templates', { ...base, providerName: 'promo_blanchiment', body: 'Bonjour {{1}}, -20 % sur le blanchiment chez {{2}}. Répondez STOP pour ne plus recevoir nos offres.', variables: ['patientFirstName', 'clinicName'] });
      expect(a.status).toBe(201);
      const b = await admin.post('/messaging/templates', { ...base, providerName: 'promo_rentree', body: 'Bonjour {{1}}, contrôle de rentrée. STOP pour vous désabonner.', variables: ['patientFirstName'] });
      expect(b.status).toBe(201);
      const bad = await admin.post('/messaging/templates', { ...base, providerName: 'promo_bad', body: 'Votre rendez-vous du {{1}}', variables: ['date'] });
      expect(bad.status).toBe(400);
      expect(bad.body.issues[0].message).toBe('errors.templateVariableMarketing');
      // Follow-up purposes keep one template per language.
      const f = { purpose: 'FOLLOW_UP', locale: 'fr', languageCode: 'fr', body: 'Bonjour {{1}}, comment allez-vous depuis votre visite du {{2}} ?', variables: ['patientFirstName', 'date'] };
      expect((await admin.post('/messaging/templates', { ...f, providerName: 'suivi_soin' })).status).toBe(201);
      expect((await admin.post('/messaging/templates', { ...f, providerName: 'suivi_soin_2' })).body.code).toBe('errors.templateTaken');
    });
  });

  describe('follow-up rules', () => {
    it('validates delays per trigger and restricts configuration to administrators', async () => {
      const recall = await admin.post('/follow-ups/rules', { name: 'Rappel', trigger: 'RECALL', delayDays: 10, action: 'TASK' });
      expect(recall.status).toBe(400);
      expect(recall.body.issues[0].message).toBe('errors.followUpDelayRange');
      expect((await reception.post('/follow-ups/rules', { name: 'Suivi', trigger: 'AFTER_COMPLETED', delayDays: 2, action: 'TASK' })).status).toBe(403);
      expect((await reception.get('/follow-ups/rules')).status).toBe(200);
    });

    it('sends the WhatsApp follow-up when possible, otherwise creates a task, once per appointment', async () => {
      const rule = await admin.post('/follow-ups/rules', { name: 'Suivi après soin', trigger: 'AFTER_COMPLETED', delayDays: 2, action: 'WHATSAPP_OR_TASK' });
      expect(rule.status).toBe(201);
      const now = Date.now();
      const a1 = await pastAppointment(patients.consenting!, 'COMPLETED', new Date(now));
      const a2 = await pastAppointment(patients.noConsent!, 'COMPLETED', new Date(now));
      // Nothing is due yet.
      let r = await messaging.processDue(new Date(now + DAY));
      expect(r.followUpsQueued + r.tasksCreated).toBe(0);

      const sendsBefore = graph.sends().length;
      r = await messaging.processDue(new Date(now + 2 * DAY + 60_000));
      expect(r).toMatchObject({ followUpsQueued: 1, tasksCreated: 1, sent: 1 });
      const msg = await prisma.message.findFirstOrThrow({ where: { appointmentId: a1 } });
      expect(msg).toMatchObject({ purpose: 'FOLLOW_UP', status: 'SENT', followUpRuleId: rule.body.id });
      expect(msg.body).toContain('Yacine');
      expect(graph.sends().length).toBe(sendsBefore + 1);
      expect(JSON.stringify(graph.sends().at(-1)!.body)).toContain('suivi_soin');
      const task = await prisma.followUpTask.findFirstOrThrow({ where: { appointmentId: a2 } });
      expect(task).toMatchObject({ type: 'FOLLOW_UP', status: 'OPEN', title: 'Suivi après soin', ruleId: rule.body.id, createdById: null });

      // A second pass creates nothing more.
      r = await messaging.processDue(new Date(now + 2 * DAY + 120_000));
      expect(r.followUpsQueued + r.tasksCreated).toBe(0);
      const rules = (await admin.get('/follow-ups/rules')).body;
      expect(rules.find((x: { id: string }) => x.id === rule.body.id).stats).toEqual({ messages: 1, tasks: 1 });
      await admin.put(`/follow-ups/rules/${rule.body.id}`, { ...rule.body, isActive: false, appointmentTypeId: null });
    });

    it('never reaches back before the rule existed', async () => {
      const old = await pastAppointment(patients.noConsent!, 'COMPLETED', new Date(Date.now() - 5 * DAY));
      await admin.post('/follow-ups/rules', { name: 'Appel J+3', trigger: 'AFTER_COMPLETED', delayDays: 3, action: 'TASK' });
      await messaging.processDue(new Date(Date.now() + 60_000));
      expect(await prisma.followUpTask.count({ where: { appointmentId: old } })).toBe(0);
    });

    it('follows up a no-show only if the patient has not booked again', async () => {
      const rule = (await admin.post('/follow-ups/rules', { name: 'Rendez-vous manqué', trigger: 'NO_SHOW', delayDays: 0, action: 'TASK' })).body;
      const rebooker = await patient('rebooker', { firstName: 'Nadia', lastName: 'Hamdi', sex: 'FEMALE', phone: '0770 12 34 56' });
      const silent = await patient('silent', { firstName: 'Karim', lastName: 'Ziani', phone: '0770 65 43 21' });
      const at = new Date(Date.now() + 60_000);
      const n1 = await pastAppointment(rebooker, 'NO_SHOW', at);
      await admin.post('/appointments', { branchId, patientId: rebooker, practitionerId: drId, date: inDays(25), startTime: '11:00', durationMinutes: 30 });
      const n2 = await pastAppointment(silent, 'NO_SHOW', at);
      await messaging.processDue(new Date(Date.now() + 120_000));
      expect(await prisma.followUpTask.count({ where: { appointmentId: n1, ruleId: rule.id } })).toBe(0);
      expect(await prisma.followUpTask.count({ where: { appointmentId: n2, ruleId: rule.id, type: 'NO_SHOW' } })).toBe(1);
    });

    it('recalls patients whose last visit is old enough and who have nothing booked', async () => {
      const rule = (await admin.post('/follow-ups/rules', { name: 'Détartrage annuel', trigger: 'RECALL', delayDays: 180, action: 'TASK' })).body;
      const recall = await patient('recall', { firstName: 'Lina', lastName: 'Rahmani', sex: 'FEMALE', phone: '0560 11 11 11' });
      const visit = await pastAppointment(recall, 'COMPLETED', new Date(Date.now() + 60_000));
      await messaging.processDue(new Date(Date.now() + 181 * DAY));
      expect(await prisma.followUpTask.count({ where: { appointmentId: visit, ruleId: rule.id, type: 'RECALL' } })).toBe(1);
    });

    it('deletes a rule but keeps what it created', async () => {
      const rules = (await admin.get('/follow-ups/rules')).body as { id: string; name: string }[];
      const rule = rules.find((r) => r.name === 'Rendez-vous manqué')!;
      expect((await admin.delete(`/follow-ups/rules/${rule.id}`)).status).toBe(204);
      expect(await prisma.followUpTask.count({ where: { type: 'NO_SHOW' } })).toBe(1);
    });
  });

  describe('tasks', () => {
    it('creates, assigns (with a notification), updates and closes a task once', async () => {
      expect((await reception.post('/follow-ups/tasks', { title: 'Rappeler', dueAt: new Date().toISOString() })).body.issues[0].message).toBe('errors.taskSubjectRequired');
      const created = await admin.post('/follow-ups/tasks', { type: 'CALL_BACK', title: 'Rappeler pour le devis', patientId: patients.consenting, dueAt: new Date(Date.now() - DAY).toISOString(), assignedToId: receptionId });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ patientName: 'Bouzid Yacine', phone: '+213550112233', assignedTo: { id: receptionId }, automatic: false });
      const notes = (await reception.get('/notifications')).body.items;
      expect(notes.some((n: { type: string }) => n.type === 'TASK_ASSIGNED')).toBe(true);

      const mine = (await reception.get('/follow-ups/tasks?assignee=me')).body;
      expect(mine.items.map((t: { id: string }) => t.id)).toContain(created.body.id);
      expect((await reception.get('/follow-ups/tasks?due=overdue')).body.items.some((t: { id: string }) => t.id === created.body.id)).toBe(true);
      const summary = (await reception.get('/follow-ups/tasks/summary')).body;
      expect(summary.mine).toBe(1);
      expect(summary.overdue).toBeGreaterThanOrEqual(1);

      const unknown = await admin.put(`/follow-ups/tasks/${created.body.id}`, { title: 'X', dueAt: new Date().toISOString(), assignedToId: '019b0000-0000-7000-8000-000000000000' });
      expect(unknown.status).toBe(400);
      const closed = await reception.post(`/follow-ups/tasks/${created.body.id}/close`, { status: 'DONE', outcome: 'Patient rappelé, devis accepté' });
      expect(closed.status).toBe(200);
      expect(closed.body).toMatchObject({ status: 'DONE', outcome: 'Patient rappelé, devis accepté', completedBy: 'Test RECEPTIONIST' });
      expect((await reception.post(`/follow-ups/tasks/${created.body.id}/close`, { status: 'CANCELLED' })).body.code).toBe('errors.taskClosed');
      expect((await admin.put(`/follow-ups/tasks/${created.body.id}`, { title: 'X', dueAt: new Date().toISOString() })).body.code).toBe('errors.taskClosed');
      expect((await marketer.get('/follow-ups/tasks')).status).toBe(403);
    });
  });

  describe('marketing', () => {
    let campaignId: string;
    let promo: { id: string };

    it('requires WhatsApp consent for marketing consent', async () => {
      const res = await admin.post('/patients', { firstName: 'Sara', lastName: 'Aït', sex: 'FEMALE', phone: '0555 98 76 54', marketingConsent: true });
      expect(res.status).toBe(400);
      expect(res.body.issues[0].message).toBe('errors.marketingNeedsWhatsapp');
      const ok = await patient('promo', { firstName: 'Sara', lastName: 'Aït', sex: 'FEMALE', phone: '0555 98 76 54', whatsappConsent: true, marketingConsent: true, dateOfBirth: '1990-05-01' });
      expect((await admin.get(`/patients/${ok}`)).body.marketingConsentAt).toBeTruthy();
    });

    it('counts recipients without exposing patients, and refuses non-marketing templates', async () => {
      const templates = (await marketer.get('/campaigns/templates')).body as { id: string; providerName: string; purpose: string }[];
      expect(templates.every((t) => t.purpose === 'MARKETING')).toBe(true);
      promo = templates.find((t) => t.providerName === 'promo_blanchiment')!;
      expect((await marketer.get('/patients')).status).toBe(403);

      const preview = await marketer.post('/campaigns/preview', { segment: {} });
      expect(preview.status).toBe(200);
      expect(preview.body.recipients).toBe(1);
      // Everyone else matches the filters but lacks consent (the patient who rebooked is excluded by default).
      expect(preview.body.withoutConsent).toBe(4);
      expect((await marketer.post('/campaigns/preview', { segment: { excludeWithUpcoming: false } })).body.withoutConsent).toBe(5);
      expect((await marketer.post('/campaigns/preview', { segment: { sex: 'MALE' } })).body.recipients).toBe(0);
      expect((await marketer.post('/campaigns/preview', { segment: { ageMin: 30, ageMax: 40 } })).body.recipients).toBe(1);
      expect((await marketer.post('/campaigns/preview', { segment: { ageMin: 50 } })).body.recipients).toBe(0);
      expect((await marketer.post('/campaigns/preview', { segment: { ageMin: 50, ageMax: 20 } })).status).toBe(400);

      const followUp = (await admin.get('/messaging/templates')).body.find((t: { purpose: string }) => t.purpose === 'FOLLOW_UP');
      const wrong = await marketer.post('/campaigns', { name: 'Test', templateId: followUp.id, segment: {} });
      expect(wrong.body.code).toBe('errors.templatePurposeMismatch');
      expect((await reception.post('/campaigns', { name: 'Test', templateId: promo.id, segment: {} })).status).toBe(403);
    });

    it('launches once, sends through the queue and completes', async () => {
      const created = await marketer.post('/campaigns', { name: 'Blanchiment printemps', templateId: promo.id, segment: { excludeWithUpcoming: true } });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ status: 'DRAFT', recipientCount: 0, templateName: 'promo_blanchiment' });
      campaignId = created.body.id;
      expect((await marketer.put(`/campaigns/${campaignId}`, { name: 'Blanchiment – printemps', templateId: promo.id, segment: {} })).body.name).toBe('Blanchiment – printemps');

      const [first, second] = await Promise.all([marketer.post(`/campaigns/${campaignId}/launch`), marketer.post(`/campaigns/${campaignId}/launch`)]);
      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([200, 409]);
      expect(await prisma.message.count({ where: { campaignId } })).toBe(1);
      const msg = await prisma.message.findFirstOrThrow({ where: { campaignId } });
      expect(msg.body).toContain('Bonjour Sara, -20 %');

      await messaging.processDue();
      const c = (await marketer.get(`/campaigns/${campaignId}`)).body;
      expect(c).toMatchObject({ status: 'COMPLETED', recipientCount: 1, stats: { sent: 1, queued: 0 } });
      expect((await marketer.put(`/campaigns/${campaignId}`, { name: 'X', templateId: promo.id, segment: {} })).body.code).toBe('errors.campaignNotEditable');
      expect((await marketer.post(`/campaigns/${campaignId}/cancel`)).body.code).toBe('errors.campaignNotEditable');
      expect((await marketer.delete(`/campaigns/${campaignId}`)).status).toBe(409);
    });

    it('withdraws marketing consent when the patient replies STOP, and cancels pending messages', async () => {
      const draft = (await marketer.post('/campaigns', { name: 'Rentrée', templateId: promo.id, segment: {}, scheduledAt: new Date(Date.now() + 7 * DAY).toISOString() })).body;
      expect((await marketer.post(`/campaigns/${draft.id}/launch`)).body.status).toBe('SENDING');
      const res = await inbound('wamid.STOP1', '213555987654', ' Stop ');
      expect(res.status).toBe(200);
      const p = await prisma.patient.findUniqueOrThrow({ where: { id: patients.promo! } });
      expect(p.marketingConsentAt).toBeNull();
      expect(p.whatsappConsentAt).not.toBeNull();
      expect(await prisma.message.count({ where: { campaignId: draft.id, status: 'CANCELLED', errorCode: 'opted_out' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'marketing.opted_out', entityId: patients.promo } })).toBe(1);
      expect((await marketer.post('/campaigns/preview', { segment: {} })).body.recipients).toBe(0);
      // A manual marketing template can no longer be sent to this patient.
      const manual = await admin.post('/communications/messages/template', { patientId: patients.promo, templateId: promo.id });
      expect(manual.body.code).toBe('errors.marketingNoConsent');

      const cancelled = await marketer.post(`/campaigns/${draft.id}/cancel`);
      expect(cancelled.body).toMatchObject({ status: 'CANCELLED' });
      const empty = (await marketer.post('/campaigns', { name: 'Vide', templateId: promo.id, segment: {} })).body;
      expect((await marketer.post(`/campaigns/${empty.id}/launch`)).body.code).toBe('errors.campaignNoRecipients');
      expect((await marketer.delete(`/campaigns/${empty.id}`)).status).toBe(204);
    });
  });

  describe('telephony', () => {
    let secret: string;
    const event = (body: object, opts: { secret?: string; ts?: number; bearer?: boolean } = {}) => {
      const raw = JSON.stringify(body);
      const req = request(app.getHttpServer()).post('/api/v1/telephony/events').set('Content-Type', 'application/json');
      if (opts.bearer) return req.set('Authorization', `Bearer ${opts.secret ?? secret}`).send(raw);
      const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
      return req.set('X-DentClinic-Timestamp', ts).set('X-DentClinic-Signature', `sha256=${signTelephonyEvent(opts.secret ?? secret, ts, raw)}`).send(raw);
    };

    it('refuses events while disabled and shows the secret only once', async () => {
      expect((await event({ callId: 'x', direction: 'inbound', status: 'missed', phone: '0550112233' }, { secret: 'nope' })).status).toBe(403);
      const gen = await admin.post('/telephony/settings/secret');
      expect(gen.status).toBe(201);
      secret = gen.body.secret;
      expect(secret.length).toBeGreaterThanOrEqual(40);
      const settings = await admin.put('/telephony/settings', { enabled: true, createMissedCallTasks: true });
      expect(settings.body).toMatchObject({ enabled: true, hasSecret: true, webhookUrl: 'http://localhost:3000/api/v1/telephony/events' });
      expect(JSON.stringify((await admin.get('/telephony/settings')).body)).not.toContain(secret);
      const row = await prisma.telephonyConfig.findUniqueOrThrow({ where: { id: 1 } });
      expect(row.webhookSecretEnc).not.toContain(secret);
      expect((await reception.get('/telephony/settings')).status).toBe(403);
    });

    it('authenticates PBX events (signature or bearer) and rejects stale or forged ones', async () => {
      const body = { callId: 'pbx-1', direction: 'inbound', status: 'missed', phone: '0550 11 22 33', extension: '201' };
      expect((await event(body, { secret: 'wrong-secret' })).status).toBe(401);
      expect((await event(body, { ts: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
      expect((await event(body, { secret: 'wrong', bearer: true })).status).toBe(401);
      const ok = await event(body);
      expect(ok.status).toBe(200);
      expect(ok.body.id).toBeTruthy();
      // Redelivery of the same call is idempotent.
      expect((await event(body, { bearer: true })).body.id).toBe(ok.body.id);
      expect(await prisma.callLog.count({ where: { providerCallId: 'pbx-1' } })).toBe(1);
      expect((await event({ ...body, callId: 'pbx-bad', status: 'lost' })).status).toBe(400);
      const anon = await event({ callId: 'pbx-anon', direction: 'inbound', status: 'missed', phone: 'anonymous' });
      expect(anon.body).toEqual({ received: true, id: null });
    });

    it('matches the patient, creates one call-back task and notifies the team', async () => {
      const call = await prisma.callLog.findUniqueOrThrow({ where: { providerCallId: 'pbx-1' } });
      expect(call).toMatchObject({ phone: '+213550112233', patientId: patients.consenting, status: 'MISSED', source: 'PBX', extension: '201' });
      const tasks = await prisma.followUpTask.findMany({ where: { callLogId: call.id } });
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ type: 'CALL_BACK', status: 'OPEN', patientId: patients.consenting });
      expect((await reception.get('/notifications')).body.items.some((n: { type: string }) => n.type === 'MISSED_CALL')).toBe(true);

      const unknown = await event({ callId: 'pbx-2', direction: 'inbound', status: 'NO ANSWER', phone: '+33 6 12 34 56 78' });
      const t2 = await prisma.followUpTask.findFirstOrThrow({ where: { callLog: { id: unknown.body.id } } });
      expect(t2).toMatchObject({ patientId: null, phone: '+33612345678' });

      const list = (await reception.get('/calls?status=MISSED')).body;
      expect(list.total).toBe(2);
      expect(list.items.find((c: { id: string }) => c.id === call.id)).toMatchObject({ patientName: 'Bouzid Yacine', openTaskId: tasks[0]!.id });
      expect((await reception.get('/calls/stats')).body).toMatchObject({ today: { missed: 2 }, awaitingCallback: 2 });
    });

    it('closes call-back tasks when the number is called back and answered', async () => {
      await event({ callId: 'pbx-3', direction: 'outbound', status: 'answered', phone: '00213550112233', durationSec: 95 });
      expect(await prisma.followUpTask.count({ where: { type: 'CALL_BACK', status: 'OPEN', patientId: patients.consenting } })).toBe(0);
      expect(await prisma.followUpTask.count({ where: { type: 'CALL_BACK', status: 'OPEN', phone: '+33612345678' } })).toBe(1);
    });

    it('logs manual calls with an optional call-back task', async () => {
      const bad = await reception.post('/calls', { direction: 'INBOUND', status: 'ANSWERED' });
      expect(bad.status).toBe(400);
      const res = await reception.post('/calls', { patientId: patients.noConsent, direction: 'INBOUND', status: 'ANSWERED', durationSec: 60, note: 'Demande de devis implant', createCallbackTask: true });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ source: 'MANUAL', phone: '+213661445566', patientName: 'Kaci Amel', handledBy: 'Test RECEPTIONIST' });
      expect(res.body.openTaskId).toBeTruthy();
      const byPhone = await reception.post('/calls', { phone: '0770 65 43 21', direction: 'OUTBOUND', status: 'BUSY' });
      expect(byPhone.body.patientId).toBe(patients.silent);
      expect((await reception.get(`/calls?patientId=${patients.noConsent}`)).body.total).toBe(1);
      expect((await reception.get('/calls?search=0661445566')).body.total).toBe(1);
      expect((await marketer.get('/calls')).status).toBe(403);
    });
  });

  it('reports Phase 5 activity on the dashboard', async () => {
    const d = (await admin.get(`/dashboard/summary?from=${inDays(-1)}&to=${inDays(1)}`)).body;
    expect(d.followUps.open).toBeGreaterThan(0);
    expect(d.calls).toMatchObject({ inbound: 3, outbound: 2, missed: 2, awaitingCallback: 2 });
    expect(d.marketing).toMatchObject({ campaigns: 2, sent: 1, optOuts: 1 });
    expect(d.modules.find((m: { module: string }) => m.module === 'marketing').available).toBe(true);
    const m = (await marketer.get(`/dashboard/summary?from=${inDays(-1)}&to=${inDays(1)}`)).body;
    expect(m.calls).toBeNull();
    expect(m.followUps).toBeNull();
    expect(m.marketing).not.toBeNull();
  });
});
