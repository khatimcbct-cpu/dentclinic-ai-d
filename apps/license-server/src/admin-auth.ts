import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { hash, verify } from '@node-rs/argon2';
import type { Db } from './db.js';
import type { Admin } from '../generated/prisma/client.js';

const SETUP_KEY = 'setup.tokenHash';
const sha256 = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex');

// Argon2id with OWASP-recommended parameters (19 MiB, 2 iterations).
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, ARGON);

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

export class AdminAuth {
  constructor(
    private readonly db: Db,
    private readonly storageDir: string,
    private readonly sessionHours: number,
  ) {}

  async needsSetup(): Promise<boolean> {
    return (await this.db.admin.count()) === 0;
  }

  /**
   * While no administrator exists, writes a one-time setup code to <storage>/setup-token.txt
   * (mode 600, readable in the hosting's file manager) and keeps only its hash.
   */
  async ensureSetupToken(log: (line: string) => void): Promise<void> {
    const file = path.join(this.storageDir, 'setup-token.txt');
    if (!(await this.needsSetup())) {
      if (existsSync(file)) unlinkSync(file);
      return;
    }
    const token = randomBytes(18).toString('base64url');
    mkdirSync(this.storageDir, { recursive: true, mode: 0o700 });
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
    await this.db.systemState.upsert({ where: { key: SETUP_KEY }, create: { key: SETUP_KEY, value: sha256(token) }, update: { value: sha256(token) } });
    log(`No administrator yet: the setup code is in ${file}`);
  }

  async checkSetupToken(token: string): Promise<boolean> {
    const row = await this.db.systemState.findUnique({ where: { key: SETUP_KEY } });
    return !!row && row.value === sha256(token.trim());
  }

  async finishSetup(): Promise<void> {
    await this.db.systemState.deleteMany({ where: { key: SETUP_KEY } });
    const file = path.join(this.storageDir, 'setup-token.txt');
    if (existsSync(file)) unlinkSync(file);
  }

  async createSession(adminId: string, ip: string | undefined): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.adminSession.create({
      data: {
        id: randomUUID(),
        tokenHash: sha256(token),
        adminId,
        ip: ip ?? null,
        expiresAt: new Date(Date.now() + this.sessionHours * 3_600_000),
      },
    });
    await this.db.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return token;
  }

  async resolve(token: string | undefined): Promise<Admin | null> {
    if (!token) return null;
    const session = await this.db.adminSession.findUnique({ where: { tokenHash: sha256(token) }, include: { admin: true } });
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    return session.admin;
  }

  async destroy(token: string | undefined): Promise<void> {
    if (token) await this.db.adminSession.deleteMany({ where: { tokenHash: sha256(token) } });
  }

  async destroyAll(adminId: string, exceptToken?: string): Promise<void> {
    await this.db.adminSession.deleteMany({
      where: { adminId, ...(exceptToken ? { tokenHash: { not: sha256(exceptToken) } } : {}) },
    });
  }
}
