import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A local stand-in for the Meta Graph API, used ONLY by the tests (WHATSAPP_GRAPH_URL).
 * Requests are recorded; every send succeeds unless a reply is scripted.
 */
export class FakeGraph {
  server!: Server;
  requests: { method: string; url: string; body: Record<string, unknown> | null }[] = [];
  replies: { status: number; body: unknown }[] = [];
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
    this.requests.push({ method: req.method!, url: req.url!, body: raw ? JSON.parse(raw) : null });
    const reply = this.replies.shift() ?? { status: 200, body: { messaging_product: 'whatsapp', contacts: [{ wa_id: '0' }], messages: [{ id: `wamid.P5TEST${++this.counter}` }] } };
    res.writeHead(reply.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  }

  sends() {
    return this.requests.filter((r) => r.method === 'POST');
  }
}
