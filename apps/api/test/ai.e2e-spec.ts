import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { MessagingService } from '../src/modules/communications/messaging.service.js';
import { APP_URL, Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

/**
 * Local stand-in for the OpenAI API (/v1) and the Meta Graph API (/v23.0), used ONLY by the
 * tests. Chat completions are answered by scripted handlers that see the real request, so the
 * tests check what the application actually sends (pseudonymised content, tools, store:false).
 */
interface Recorded {
  method: string;
  url: string;
  auth: string | undefined;
  contentType: string | undefined;
  body: Record<string, unknown> | null;
  raw: Buffer;
}
type Reply = { status: number; body: unknown; raw?: Buffer; contentType?: string };
type ChatBody = { model: string; store: boolean; messages: { role: string; content: string | null; tool_calls?: unknown[] }[]; tools?: { function: { name: string } }[] };
type ChatHandler = (body: ChatBody) => Reply;

const text = (content: string): Reply => ({ status: 200, body: { choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } });
const toolCall = (name: string, args: object, id = `call_${name}`): Reply => ({
  status: 200,
  body: { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }], usage: { prompt_tokens: 120, completion_tokens: 15 } },
});
const lastToolResult = (b: ChatBody) => JSON.parse([...b.messages].reverse().find((m) => m.role === 'tool')!.content!) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- arbitrary tool JSON in assertions

class FakeProviders {
  server!: Server;
  base = '';
  requests: Recorded[] = [];
  chat: ChatHandler[] = [];
  other: Reply[] = [];
  private counter = 0;

  async start() {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    return new Promise<void>((r) => this.server.close(() => r()));
  }

  chatRequests() {
    return this.requests.filter((r) => r.url === '/v1/chat/completions').map((r) => r.body as unknown as ChatBody);
  }

  graphSends() {
    return this.requests.filter((r) => r.method === 'POST' && r.url.startsWith('/v23.0/'));
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks);
    const json = req.headers['content-type']?.includes('application/json');
    const body = json && raw.length ? (JSON.parse(raw.toString('utf8')) as Record<string, unknown>) : null;
    this.requests.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, contentType: req.headers['content-type'], body, raw });
    let reply: Reply;
    if (req.url === '/v1/chat/completions') {
      const h = this.chat.shift();
      reply = h ? h(body as unknown as ChatBody) : text('Bonjour, comment puis-je vous aider ?');
    } else if (this.other.length) {
      reply = this.other.shift()!;
    } else if (req.url === '/v1/models') {
      reply = { status: 200, body: { object: 'list', data: [{ id: 'whisper-test' }, { id: 'gpt-test-mini' }, { id: 'models/gemini-test' }] } };
    } else if (req.url!.startsWith('/v1/models/')) {
      reply = { status: 200, body: { id: decodeURIComponent(req.url!.slice(11)), object: 'model' } };
    } else if (req.url === '/v1/audio/transcriptions') {
      reply = { status: 200, body: { text: 'Je voudrais connaître vos horaires' } };
    } else if (req.url === '/v23.0/media-voice-1') {
      reply = { status: 200, body: { url: `${this.base}/files/voice-1.ogg`, mime_type: 'audio/ogg; codecs=opus', file_size: 6, id: 'media-voice-1' } };
    } else if (req.url === '/files/voice-1.ogg') {
      reply = { status: 200, body: null, raw: Buffer.from('OggS\0\0'), contentType: 'audio/ogg' };
    } else if (req.method === 'GET') {
      reply = { status: 200, body: { display_phone_number: '+213 550 00 00 00', verified_name: 'Cabinet El Amel', id: '1234567890' } };
    } else {
      reply = { status: 200, body: { messaging_product: 'whatsapp', messages: [{ id: `wamid.AI${++this.counter}` }] } };
    }
    res.writeHead(reply.status, { 'Content-Type': reply.contentType ?? 'application/json' });
    res.end(reply.raw ?? JSON.stringify(reply.body));
  }
}

const API_KEY = 'sk-test-0123456789abcdefghijklmnop';
const WA_SECRET = 'app-secret-for-tests-0123456789';

describe('AI receptionist (e2e)', () => {
  const fake = new FakeProviders();
  let app: INestApplication;
  let admin: Client;
  let messaging: MessagingService;
  let roles: { id: string; key: string | null }[];
  let branchId: string;
  let drId: string;
  let patientId: string;
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 2 });

  const webhook = (payload: object) => {
    const raw = JSON.stringify(payload);
    const sig = `sha256=${createHmac('sha256', WA_SECRET).update(raw).digest('hex')}`;
    return request(app.getHttpServer()).post('/api/v1/webhooks/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(raw);
  };
  const inbound = (id: string, from: string, message: object) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), ...message }] } }] }],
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

  const settings = (over: object = {}) => ({
    enabled: true, model: 'gpt-test-mini', transcriptionModel: 'whisper-test', assistantName: 'Lina',
    clinicInstructions: 'Détartrage : 3000 DA. Parking gratuit.', whatsappAutoReply: false, transcribeVoiceNotes: false,
    allowBooking: true, allowCancellation: true, maxRepliesPerConversation: 20, dailyReplyLimit: 300, acknowledgeDataProcessing: true, ...over,
  });

  beforeAll(async () => {
    await fake.start();
    await resetDatabase();
    app = await createTestApp({ WHATSAPP_GRAPH_URL: `${fake.base}/v23.0`, OPENAI_BASE_URL: `${fake.base}/v1` });
    messaging = app.get(MessagingService);
    admin = new Client(app);
    await admin.post('/setup', setupPayload());
    roles = (await admin.get('/roles')).body;
    branchId = (await admin.get('/branches')).body[0].id;
    drId = (await admin.post('/practitioners', { firstName: 'Samir', lastName: 'Meziane', branchIds: [branchId] })).body.id;
    patientId = (await admin.post('/patients', { firstName: 'Yacine', lastName: 'Bouzid', sex: 'MALE', phone: '0550 11 22 33', whatsappConsent: true })).body.id;
    expect(drId && patientId).toBeTruthy();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await fake.stop();
  });

  describe('settings', () => {
    it('is disabled by default; the console refuses to start', async () => {
      expect((await admin.get('/ai/status')).body).toEqual({ enabled: false, transcription: false });
      const res = await admin.post('/ai/console', {});
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('errors.aiDisabled');
    });

    it('refuses to enable without key, model and acknowledgement', async () => {
      let res = await admin.put('/ai/settings', { enabled: true, acknowledgeDataProcessing: true });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('errors.aiNotConfigured');
      expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(expect.arrayContaining(['apiKey', 'model']));
      res = await admin.put('/ai/settings', { ...settings({ acknowledgeDataProcessing: false }), apiKey: API_KEY });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('errors.aiAcknowledgementRequired');
      res = await admin.put('/ai/settings', { transcribeVoiceNotes: true });
      expect(res.status).toBe(400);
      expect(res.body.issues[0].path).toBe('transcriptionModel');
    });

    it('stores the API key encrypted, records the acknowledgement and never returns the key', async () => {
      const res = await admin.put('/ai/settings', { ...settings(), apiKey: API_KEY });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ enabled: true, hasApiKey: true, model: 'gpt-test-mini', encryptionAvailable: true, acknowledgedBy: expect.any(String) });
      expect(JSON.stringify(res.body)).not.toContain(API_KEY);
      const row = await prisma.aiConfig.findUniqueOrThrow({ where: { id: 1 } });
      expect(row.apiKeyEnc).toMatch(/^v1\./);
      expect(row.apiKeyEnc).not.toContain(API_KEY);
      expect(row.acknowledgedAt).toBeInstanceOf(Date);
      const audit = await prisma.auditLog.findFirst({ where: { action: 'ai.settings_updated' }, orderBy: { createdAt: 'desc' } });
      expect(JSON.stringify(audit?.metadata)).not.toContain(API_KEY);
      // Saving again without a key keeps the stored one.
      expect((await admin.put('/ai/settings', settings())).body.hasApiKey).toBe(true);
      expect((await admin.get('/ai/status')).body).toEqual({ enabled: true, transcription: true });
    });

    it('tests the connection against the provider and reports its real answer', async () => {
      let res = await admin.post('/ai/settings/test');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true, message: null, modelAvailable: true, transcriptionModelAvailable: true });
      const probe = fake.requests.filter((r) => r.url.startsWith('/v1/models'));
      expect(probe.map((r) => r.url)).toEqual(['/v1/models', '/v1/models']);
      expect(probe[0]!.auth).toBe(`Bearer ${API_KEY}`);

      fake.other.push({ status: 401, body: { error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } } });
      res = await admin.post('/ai/settings/test');
      expect(res.body).toMatchObject({ ok: false, message: 'Incorrect API key provided', modelAvailable: false });
      expect((await admin.get('/ai/settings')).body.lastTest).toMatchObject({ ok: false, message: 'Incorrect API key provided' });
    });
  });

  describe('providers', () => {
    it('lists the models of the stored key, and of a key being typed', async () => {
      let res = await admin.post('/ai/settings/models', { provider: 'openai' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ models: ['gemini-test', 'gpt-test-mini', 'whisper-test'] });
      expect(fake.requests.at(-1)!.auth).toBe(`Bearer ${API_KEY}`);
      // Another provider never receives the stored key.
      res = await admin.post('/ai/settings/models', { provider: 'custom', baseUrl: `${fake.base}/v1` });
      expect(res.status).toBe(400);
      expect(res.body.issues[0].path).toBe('apiKey');
      res = await admin.post('/ai/settings/models', { provider: 'custom', baseUrl: `${fake.base}/v1`, apiKey: 'typed-key' });
      expect(res.body.models).toContain('gpt-test-mini');
      expect(fake.requests.at(-1)!.auth).toBe('Bearer typed-key');
      // Plain http is refused except on this machine.
      res = await admin.post('/ai/settings/models', { provider: 'custom', baseUrl: 'http://example.com/v1', apiKey: 'k' });
      expect(res.status).toBe(400);
      fake.other.push({ status: 401, body: [{ error: { code: 401, message: 'API key not valid' } }] });
      res = await admin.post('/ai/settings/models', { provider: 'openai' });
      expect(res.status).toBe(502);
      expect(res.body.code).toBe('errors.aiProviderError');
    });

    it('requires a new key when the provider changes, and uses standard fields for other providers', async () => {
      let res = await admin.put('/ai/settings', { ...settings(), provider: 'custom', baseUrl: `${fake.base}/v1` });
      expect(res.status).toBe(400);
      expect(res.body.issues.map((i: { path: string }) => i.path)).toContain('apiKey');
      res = await admin.put('/ai/settings', { ...settings(), provider: 'custom', apiKey: API_KEY });
      expect(res.body.issues.map((i: { path: string }) => i.path)).toContain('baseUrl');
      res = await admin.put('/ai/settings', { ...settings(), provider: 'custom', baseUrl: `${fake.base}/v1`, apiKey: API_KEY });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ provider: 'custom', baseUrl: `${fake.base}/v1`, lastTest: null });

      const conv = (await admin.post('/ai/console', {})).body;
      fake.chat.push(() => text('Bonjour !'));
      res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Bonjour' });
      expect(res.body.reply).toBe('Bonjour !');
      const sent = fake.chatRequests().at(-1)! as unknown as Record<string, unknown>;
      expect(sent).toMatchObject({ model: 'gpt-test-mini', max_tokens: 400 });
      expect(sent).not.toHaveProperty('store');
      expect(sent).not.toHaveProperty('max_completion_tokens');
      expect(sent).not.toHaveProperty('parallel_tool_calls');

      // Back to OpenAI (same fake address through OPENAI_BASE_URL).
      res = await admin.put('/ai/settings', { ...settings(), provider: 'openai', apiKey: API_KEY });
      expect(res.body).toMatchObject({ provider: 'openai', baseUrl: null });
    });
  });

  describe('console', () => {
    it('answers an unknown caller without booking tools and with store:false', async () => {
      const conv = (await admin.post('/ai/console', {})).body;
      expect(conv).toMatchObject({ channel: 'CONSOLE', status: 'ACTIVE', patientId: null, messages: [] });
      fake.chat.push(() => text('Bonjour ! Nous sommes ouverts du dimanche au jeudi.'));
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Bonjour, vous ouvrez quand ?' });
      expect(res.status).toBe(200);
      expect(res.body.reply).toBe('Bonjour ! Nous sommes ouverts du dimanche au jeudi.');
      expect(res.body.conversation.messages.map((m: { role: string }) => m.role)).toEqual(['USER', 'ASSISTANT']);
      const sent = fake.chatRequests().at(-1)!;
      expect(sent).toMatchObject({ model: 'gpt-test-mini', store: false });
      const toolNames = sent.tools!.map((t) => t.function.name);
      expect(toolNames).toEqual(['list_services', 'find_available_slots', 'transfer_to_staff']);
      expect(sent.messages[0]!.content).toContain('Détartrage : 3000 DA');
      expect(sent.messages[0]!.content).toContain('Lina');
    });

    it('pseudonymises the patient’s name, phone and e-mail before calling the provider', async () => {
      const conv = (await admin.post('/ai/console', { patientId })).body;
      expect(conv.patientName).toBe('Bouzid Yacine');
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Je suis Yacine BOUZID, 0550 11 22 33, yacine@mail.dz' });
      expect(res.status).toBe(200);
      const sent = JSON.stringify(fake.chatRequests().at(-1)!.messages);
      expect(sent).toContain('Je suis [NOM] [NOM], [NUMERO], [EMAIL]');
      const leak = sent.match(/.{40}(Bouzid|Yacine|550 ?11 ?22|yacine@).{40}/i); expect(leak?.[0]).toBeUndefined();
      // Stored locally as written.
      expect(res.body.conversation.messages[0].content).toContain('Yacine BOUZID');
      expect(fake.chatRequests().at(-1)!.tools!.map((t) => t.function.name)).toEqual(
        expect.arrayContaining(['list_upcoming_appointments', 'book_appointment', 'cancel_appointment']),
      );
    });

    it('books a free slot through the tools, as an AI_RECEPTIONIST appointment', async () => {
      const conv = (await admin.post('/ai/console', { patientId })).body;
      let chosen: { date: string; start_time: string; practitioner_id: string } | undefined;
      fake.chat.push(
        () => toolCall('find_available_slots', { part_of_day: 'morning' }),
        (b) => {
          const r = lastToolResult(b);
          expect(r.ok).toBe(true);
          expect(r.slots.length).toBeGreaterThan(0);
          chosen = r.slots[0];
          return toolCall('book_appointment', { date: chosen!.date, start_time: chosen!.start_time, practitioner_id: chosen!.practitioner_id, branch_id: r.branch.id, reason: 'Contrôle' });
        },
        (b) => {
          const r = lastToolResult(b);
          expect(r).toMatchObject({ ok: true, appointment: { date: chosen!.date, start_time: chosen!.start_time, practitioner_name: 'Dr Samir Meziane' } });
          return text(`C’est réservé pour le ${chosen!.date} à ${chosen!.start_time}.`);
        },
      );
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Je veux un rendez-vous le matin, le premier possible' });
      expect(res.status).toBe(200);
      expect(res.body.reply).toContain('réservé');
      expect(res.body.conversation.messages.filter((m: { role: string }) => m.role === 'TOOL').map((m: { toolName: string }) => m.toolName)).toEqual(['find_available_slots', 'book_appointment']);

      const appts = (await admin.get(`/appointments?patientId=${patientId}`)).body as { source: string; date: string; startTime: string; reason: string }[];
      expect(appts).toHaveLength(1);
      expect(appts[0]).toMatchObject({ source: 'AI_RECEPTIONIST', date: chosen!.date, startTime: chosen!.start_time, reason: 'Contrôle' });
      const notes = (await admin.get('/notifications')).body.items as { type: string; params: Record<string, string> }[];
      expect(notes.find((n) => n.type === 'AI_BOOKED')?.params).toMatchObject({ name: 'Bouzid Yacine', time: chosen!.start_time });
      expect(await prisma.auditLog.count({ where: { action: 'ai.appointment_booked' } })).toBe(1);

      // The same slot is now taken: a second booking attempt is refused by the API, not by the model.
      const conv2 = (await admin.post('/ai/console', { patientId })).body;
      fake.chat.push(
        () => toolCall('book_appointment', { date: chosen!.date, start_time: chosen!.start_time, practitioner_id: drId, branch_id: branchId }),
        (b) => {
          expect(lastToolResult(b)).toEqual({ ok: false, error: 'slot_unavailable' });
          return text('Ce créneau n’est plus disponible.');
        },
      );
      expect((await admin.post(`/ai/console/${conv2.id}/messages`, { text: 'Même créneau svp' })).status).toBe(200);
      expect((await admin.get(`/appointments?patientId=${patientId}`)).body).toHaveLength(1);
    });

    it('refuses slots outside opening hours or the booking window', async () => {
      const conv = (await admin.post('/ai/console', { patientId })).body;
      fake.chat.push(
        () => toolCall('book_appointment', { date: '2026-12-31', start_time: '03:00', practitioner_id: drId, branch_id: branchId }),
        (b) => {
          expect(lastToolResult(b).ok).toBe(false);
          return toolCall('book_appointment', { date: '2030-01-06', start_time: '09:00', practitioner_id: drId, branch_id: branchId }, 'call_2');
        },
        (b) => {
          expect(lastToolResult(b)).toEqual({ ok: false, error: 'outside_booking_window' });
          return text('Désolée, ce n’est pas possible.');
        },
      );
      expect((await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Demain 3h du matin' })).status).toBe(200);
      expect((await admin.get(`/appointments?patientId=${patientId}`)).body).toHaveLength(1);
    });

    it('cancels the patient’s appointment when allowed', async () => {
      const conv = (await admin.post('/ai/console', { patientId })).body;
      fake.chat.push(
        () => toolCall('list_upcoming_appointments', {}),
        (b) => toolCall('cancel_appointment', { appointment_id: lastToolResult(b).appointments[0].id }),
        (b) => {
          expect(lastToolResult(b).ok).toBe(true);
          return text('Votre rendez-vous est annulé.');
        },
      );
      expect((await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Annulez mon rendez-vous' })).status).toBe(200);
      const appts = (await admin.get(`/appointments?patientId=${patientId}&includeCancelled=true`)).body as { status: string; cancelReason: string }[];
      expect(appts[0]).toMatchObject({ status: 'CANCELLED', cancelReason: 'Demande du patient (réceptionniste IA)' });
    });

    it('hands off to staff, stops replying, and can be resumed', async () => {
      const conv = (await admin.post('/ai/console', {})).body;
      fake.chat.push(
        () => toolCall('transfer_to_staff', { reason: 'Question de facturation' }),
        () => text('Je transmets votre demande à l’accueil.'),
      );
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'J’ai un problème avec ma facture' });
      expect(res.body.conversation).toMatchObject({ status: 'HANDED_OFF', handoffReason: 'Question de facturation' });
      const notes = (await admin.get('/notifications')).body.items as { type: string; link: string }[];
      expect(notes.find((n) => n.type === 'AI_HANDOFF')?.link).toBe(`/ai-receptionist?conversation=${conv.id}`);

      const again = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Allô ?' });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('errors.aiConversationClosed');

      const resumed = await admin.post(`/ai/conversations/${conv.id}/resume`);
      expect(resumed.body).toMatchObject({ status: 'ACTIVE', handoffReason: null, replies: 0 });
      expect((await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Merci' })).status).toBe(200);
    });

    it('reports provider errors honestly and keeps the patient message', async () => {
      const conv = (await admin.post('/ai/console', {})).body;
      fake.chat.push(() => ({ status: 429, body: { error: { message: 'Rate limit reached for requests' } } }));
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Bonjour' });
      expect(res.status).toBe(502);
      expect(res.body).toMatchObject({ code: 'errors.aiProviderError', message: 'Rate limit reached for requests' });
      const detail = (await admin.get(`/ai/conversations/${conv.id}`)).body;
      expect(detail.messages.map((m: { role: string }) => m.role)).toEqual(['USER']);
    });

    it('enforces the per-conversation reply limit by handing off', async () => {
      const conv = (await admin.post('/ai/console', {})).body;
      await prisma.aiConversation.update({ where: { id: conv.id }, data: { replies: 20 } });
      const res = await admin.post(`/ai/console/${conv.id}/messages`, { text: 'Encore une question' });
      expect(res.status).toBe(429);
      expect(res.body.code).toBe('errors.aiLimitReached');
      expect((await admin.get(`/ai/conversations/${conv.id}`)).body.status).toBe('HANDED_OFF');
    });

    it('transcribes a console recording and validates the upload', async () => {
      const ok = await request(app.getHttpServer())
        .post('/api/v1/ai/console/transcribe')
        .set('Cookie', (admin as unknown as { header(): string }).header())
        .set('Origin', APP_URL)
        .set('x-csrf-token', admin.csrf!)
        .attach('audio', Buffer.from('webm-audio-bytes'), { filename: 'rec.webm', contentType: 'audio/webm' });
      expect(ok.status).toBe(200);
      expect(ok.body).toEqual({ text: 'Je voudrais connaître vos horaires' });
      const upload = fake.requests.find((r) => r.url === '/v1/audio/transcriptions')!;
      expect(upload.contentType).toMatch(/^multipart\/form-data/);
      expect(upload.raw.toString()).toContain('whisper-test');

      const bad = await request(app.getHttpServer())
        .post('/api/v1/ai/console/transcribe')
        .set('Cookie', (admin as unknown as { header(): string }).header())
        .set('Origin', APP_URL)
        .set('x-csrf-token', admin.csrf!)
        .attach('audio', Buffer.from('not audio'), { filename: 'x.txt', contentType: 'text/plain' });
      expect(bad.status).toBe(400);
      expect(bad.body.code).toBe('errors.audioInvalid');
    });

    it('lists conversations with filters', async () => {
      const res = await admin.get('/ai/conversations?channel=CONSOLE&status=HANDED_OFF');
      expect(res.status).toBe(200);
      expect(res.body.items.length).toBeGreaterThan(0);
      expect(res.body.items.every((c: { channel: string; status: string }) => c.channel === 'CONSOLE' && c.status === 'HANDED_OFF')).toBe(true);
    });
  });

  describe('WhatsApp auto-reply', () => {
    beforeAll(async () => {
      expect((await admin.put('/messaging/settings', {
        enabled: true, phoneNumberId: '1098765432', accessToken: 'EAAG-test-token-0123456789', appSecret: WA_SECRET,
        remindersEnabled: false, reminderHoursBefore: 24, autoConfirmation: false, autoCancellation: false,
      })).status).toBe(200);
    });

    it('does not reply while auto-reply is off', async () => {
      const before = fake.graphSends().length;
      expect((await webhook(inbound('wamid.IN-off', '213550112233', { type: 'text', text: { body: 'Bonjour' } }))).status).toBe(200);
      await messaging.drainInbound();
      expect(fake.graphSends().length).toBe(before);
    });

    it('replies to a known patient and records the AI conversation', async () => {
      expect((await admin.put('/ai/settings', settings({ whatsappAutoReply: true }))).status).toBe(200);
      fake.chat.push(() => text('Bonjour ! Le cabinet ouvre à 8h.'));
      expect((await webhook(inbound('wamid.IN-1', '213550112233', { type: 'text', text: { body: 'Vous ouvrez à quelle heure ?' } }))).status).toBe(200);
      await messaging.drainInbound();
      const send = fake.graphSends().at(-1)!;
      expect(send.body).toMatchObject({ to: '213550112233', type: 'text', text: { body: 'Bonjour ! Le cabinet ouvre à 8h.' } });
      const thread = (await admin.get(`/communications/messages?patientId=${patientId}`)).body.messages as { direction: string; aiGenerated: boolean; createdBy: string | null; status: string }[];
      expect(thread.at(-1)).toMatchObject({ direction: 'OUTBOUND', aiGenerated: true, createdBy: null, status: 'SENT' });
      const convs = (await admin.get('/ai/conversations?channel=WHATSAPP')).body.items;
      expect(convs[0]).toMatchObject({ patientId, phone: '+213550112233', status: 'ACTIVE', replies: 1 });
      // The inbox no longer counts the patient message as awaiting a reply.
      const inbox = (await admin.get('/communications/conversations')).body.items as { patientId: string; awaitingReply: number }[];
      expect(inbox.find((c) => c.patientId === patientId)?.awaitingReply).toBe(0);
    });

    it('transcribes a voice note, then answers it', async () => {
      expect((await admin.put('/ai/settings', settings({ whatsappAutoReply: true, transcribeVoiceNotes: true }))).status).toBe(200);
      fake.chat.push((b) => {
        expect(b.messages.at(-1)!.content).toBe('Je voudrais connaître vos horaires');
        return text('Nous sommes ouverts de 8h à 17h.');
      });
      await webhook(inbound('wamid.IN-voice', '213550112233', { type: 'audio', audio: { id: 'media-voice-1', mime_type: 'audio/ogg; codecs=opus', voice: true } }));
      await messaging.drainInbound();
      const download = fake.requests.filter((r) => r.url === '/v23.0/media-voice-1' || r.url === '/files/voice-1.ogg');
      expect(download).toHaveLength(2);
      expect(download[1]!.auth).toBe('Bearer EAAG-test-token-0123456789');
      const thread = (await admin.get(`/communications/messages?patientId=${patientId}`)).body.messages as { body: string }[];
      expect(thread.map((m) => m.body)).toEqual(expect.arrayContaining(['[audio] Je voudrais connaître vos horaires', 'Nous sommes ouverts de 8h à 17h.']));
    });

    it('hands off to staff when the provider fails', async () => {
      fake.chat.push(() => ({ status: 500, body: { error: { message: 'The server had an error' } } }));
      const sends = fake.graphSends().length;
      await webhook(inbound('wamid.IN-2', '213661000111', { type: 'text', text: { body: 'Salam, kayen rendez-vous ghodwa ?' } }));
      await messaging.drainInbound();
      expect(fake.graphSends().length).toBe(sends);
      const conv = (await admin.get('/ai/conversations?channel=WHATSAPP')).body.items.find((c: { phone: string }) => c.phone === '+213661000111');
      expect(conv).toMatchObject({ status: 'HANDED_OFF', patientId: null, handoffReason: expect.stringContaining('The server had an error') });
      // Still handed off: a new message gets no automatic reply.
      await webhook(inbound('wamid.IN-3', '213661000111', { type: 'text', text: { body: 'Allô ?' } }));
      await messaging.drainInbound();
      expect(fake.graphSends().length).toBe(sends);
    });

    it('stays silent when a staff member answered recently', async () => {
      const unknown = '+213770123456';
      await webhook(inbound('wamid.IN-4', '213770123456', { type: 'text', text: { body: 'Bonjour' } }));
      await messaging.drainInbound();
      expect((await admin.post('/communications/messages/text', { phone: unknown, body: 'Bonjour, ici l’accueil.' })).status).toBe(201);
      const sends = fake.graphSends().length;
      await webhook(inbound('wamid.IN-5', '213770123456', { type: 'text', text: { body: 'Merci !' } }));
      await messaging.drainInbound();
      expect(fake.graphSends().length).toBe(sends);
    });
  });

  describe('access control and dashboard', () => {
    it('applies the AI permissions', async () => {
      const accountant = await staff('compta@elamel.dz', 'ACCOUNTANT');
      expect((await accountant.get('/ai/conversations')).status).toBe(403);
      const reception = await staff('accueil@elamel.dz', 'RECEPTIONIST');
      expect((await reception.get('/ai/conversations')).status).toBe(200);
      expect((await reception.get('/ai/settings')).status).toBe(403);
      expect((await reception.post('/ai/console', {})).status).toBe(201);
    });

    it('reports AI activity on the dashboard', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const res = await admin.get(`/dashboard/summary?from=${today}&to=${today}`);
      expect(res.status).toBe(200);
      expect(res.body.ai).toMatchObject({ enabled: true, conversations: expect.any(Number), replies: expect.any(Number), handedOff: expect.any(Number) });
      expect(res.body.ai.conversations).toBeGreaterThanOrEqual(2);
      expect(res.body.ai.replies).toBeGreaterThanOrEqual(2);
      expect(res.body.modules.find((m: { module: string }) => m.module === 'aiReceptionist').available).toBe(true);
    });
  });
});
