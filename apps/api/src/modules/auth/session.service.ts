import { Inject, Injectable } from '@nestjs/common';
import type { SessionInfo } from '@dentclinic/shared';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { randomToken, sha256 } from '../../common/utils/crypto.js';
import { AccessService } from './access.service.js';

const TOUCH_INTERVAL_MS = 60_000;
const SETTINGS_CACHE_MS = 60_000;

export interface ValidatedSession {
  auth: AuthContext;
  csrfTokenHash: string;
}

@Injectable()
export class SessionService {
  private idleCache: { minutes: number; at: number } | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Creates a session; returns the raw tokens (only their hashes are stored). */
  async create(userId: string, meta: RequestMeta, db: Tx | PrismaService = this.prisma) {
    const token = randomToken(32);
    const csrfToken = randomToken(32);
    const expiresAt = new Date(Date.now() + this.config.SESSION_MAX_HOURS * 3_600_000);
    const session = await db.session.create({
      data: {
        userId,
        tokenHash: sha256(token),
        csrfTokenHash: sha256(csrfToken),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt,
      },
    });
    return { token, csrfToken, session };
  }

  async validate(token: string): Promise<ValidatedSession | null> {
    if (!token || token.length > 128) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!session || session.revokedAt) return null;
    const now = Date.now();
    const idleMs = (await this.idleMinutes()) * 60_000;
    const { user } = session;
    if (
      session.expiresAt.getTime() <= now ||
      session.lastSeenAt.getTime() + idleMs <= now ||
      !user.isActive ||
      user.deletedAt
    ) {
      if (!session.revokedAt) {
        await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      }
      return null;
    }
    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    const access = await this.access.load(user.id);
    return {
      csrfTokenHash: session.csrfTokenHash,
      auth: {
        sessionId: session.id,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          locale: user.locale,
          allBranches: user.allBranches,
          mustChangePassword: user.mustChangePassword,
        },
        ...access,
      },
    };
  }

  async revoke(sessionId: string, userId?: string): Promise<boolean> {
    const r = await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null, ...(userId ? { userId } : {}) },
      data: { revokedAt: new Date() },
    });
    return r.count > 0;
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string, db: Tx | PrismaService = this.prisma): Promise<number> {
    const r = await db.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
    return r.count;
  }

  async listActive(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const idleMs = (await this.idleMinutes()) * 60_000;
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() }, lastSeenAt: { gt: new Date(Date.now() - idleMs) } },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
    });
    return sessions.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      current: s.id === currentSessionId,
    }));
  }

  /** Number of currently valid sessions (dashboard metric). */
  async countActive(): Promise<number> {
    const idleMs = (await this.idleMinutes()) * 60_000;
    return this.prisma.session.count({
      where: { revokedAt: null, expiresAt: { gt: new Date() }, lastSeenAt: { gt: new Date(Date.now() - idleMs) } },
    });
  }

  invalidateSettingsCache(): void {
    this.idleCache = undefined;
  }

  private async idleMinutes(): Promise<number> {
    if (this.idleCache && Date.now() - this.idleCache.at < SETTINGS_CACHE_MS) return this.idleCache.minutes;
    const s = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { sessionIdleMinutes: true } });
    const minutes = s?.sessionIdleMinutes ?? 60;
    this.idleCache = { minutes, at: Date.now() };
    return minutes;
  }
}
