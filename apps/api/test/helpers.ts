import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import { CSRF_COOKIE, CSRF_HEADER } from '@dentclinic/shared';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/bootstrap.js';
import { loadConfig } from '../src/config/env.js';
import { loadEnvFiles } from '../src/load-env.js';

export const SETUP_TOKEN = 'e2e-setup-token-0123456789abcdef';
export const APP_URL = 'http://localhost:3000';

/** TEST_DATABASE_URL, or DATABASE_URL with the database name suffixed by `_test`. */
export function testDatabaseUrl(): string {
  loadEnvFiles();
  const explicit = process.env['TEST_DATABASE_URL'] || undefined;
  const url = new URL(explicit ?? process.env['DATABASE_URL'] ?? '');
  if (!explicit) url.pathname = `${url.pathname}_test`;
  if (!url.pathname.endsWith('_test')) {
    throw new Error('Refusing to run e2e tests: the test database name must end with "_test"');
  }
  return url.toString();
}

/** Deletes all rows (reference data is re-synchronised when the app boots). */
export async function resetDatabase(): Promise<void> {
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 1 });
  try {
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of [
      'cash_closings', 'payments', 'invoice_lines', 'invoices', 'expenses', 'treatments',
      'follow_up_tasks', 'call_logs', 'telephony_config', 'campaigns', 'follow_up_rules',
      'ai_messages', 'ai_conversations', 'ai_config', 'notifications', 'messages', 'message_templates', 'whatsapp_config',
      'appointments', 'appointment_types', 'rooms', 'practitioner_branches', 'practitioners', 'patients', 'sequences',
      'audit_logs', 'sessions', 'user_branches', 'user_roles', 'role_permissions', 'users',
      'roles', 'permissions', 'branches', 'clinic_settings', 'system_state', 'communes',
    ]) {
      await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    }
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await prisma.$disconnect();
  }
}

export async function createTestApp(overrides: Record<string, string> = {}): Promise<INestApplication> {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl(),
    DATABASE_POOL_SIZE: '5',
    APP_URL,
    APP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    SETUP_TOKEN,
    STORAGE_DIR: '/tmp/dentclinic-e2e-storage',
    LOG_LEVEL: 'error',
    MESSAGING_WORKER: 'false',
    ...overrides,
  });
  const app = await createApp(config);
  await app.init();
  return app;
}

/** Minimal cookie-aware client that echoes the CSRF cookie like the web front-end. */
export class Client {
  private cookies = new Map<string, string>();

  constructor(private readonly app: INestApplication) {}

  get csrf(): string | undefined {
    return this.cookies.get(CSRF_COOKIE);
  }

  private store(res: request.Response) {
    const set = res.headers['set-cookie'] as unknown as string[] | undefined;
    for (const c of set ?? []) {
      const [pair] = c.split(';');
      const idx = pair!.indexOf('=');
      const name = pair!.slice(0, idx);
      const value = decodeURIComponent(pair!.slice(idx + 1));
      if (!value || /expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }

  private header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  }

  async send(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
    opts: { csrf?: boolean } = {},
  ): Promise<request.Response> {
    let req = request(this.app.getHttpServer())[method](`/api/v1${path}`).set('Cookie', this.header());
    if (method !== 'get') {
      req = req.set('Origin', APP_URL);
      if (opts.csrf !== false && this.csrf) req = req.set(CSRF_HEADER, this.csrf);
    }
    if (body) req = req.send(body);
    return this.store(await req);
  }

  get = (path: string): Promise<request.Response> => this.send('get', path);
  post = (path: string, body?: object, opts?: { csrf?: boolean }): Promise<request.Response> =>
    this.send('post', path, body, opts);
  put = (path: string, body?: object): Promise<request.Response> => this.send('put', path, body);
  patch = (path: string, body?: object): Promise<request.Response> => this.send('patch', path, body);
  delete = (path: string): Promise<request.Response> => this.send('delete', path);
}

export const ADMIN = { email: 'admin@cabinet-elamel.dz', password: 'AdminPass2026' };

export function setupPayload(overrides: Partial<{ setupToken: string }> = {}) {
  return {
    setupToken: SETUP_TOKEN,
    locale: 'fr',
    clinic: { name: 'Cabinet Dentaire El Amel', phone: '0550 12 34 56', wilayaCode: 16, commune: 'Hydra', address: '12 rue Didouche Mourad' },
    admin: { firstName: 'Karim', lastName: 'Haddad', email: ADMIN.email, password: ADMIN.password },
    ...overrides,
  };
}
