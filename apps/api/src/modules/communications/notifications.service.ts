import { Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { SUPER_ADMIN_ROLE, type NotificationDto, type NotificationListDto, type NotificationType, type PermissionKey } from '@dentclinic/shared';
import { Errors } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const toDto = (n: Prisma.NotificationGetPayload<object>): NotificationDto => ({
  id: n.id,
  type: n.type,
  params: n.params as Record<string, string>,
  link: n.link,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

/** In-app notifications for staff. Parameters hold display data only (names), never message content. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Notifies every active user holding `permission` (Super Administrators included). */
  async notifyPermission(permission: PermissionKey, type: NotificationType, params: Record<string, string>, link: string | null): Promise<number> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        roles: { some: { role: { OR: [{ key: SUPER_ADMIN_ROLE }, { permissions: { some: { permissionKey: permission } } }] } } },
      },
      select: { id: true },
    });
    if (!users.length) return 0;
    await this.prisma.notification.createMany({ data: users.map((u) => ({ userId: u.id, type, params, link })) });
    return users.length;
  }

  async notifyUser(userId: string, type: NotificationType, params: Record<string, string>, link: string | null): Promise<void> {
    await this.prisma.notification.create({ data: { userId, type, params, link } });
  }

    async list(userId: string, unreadOnly: boolean): Promise<NotificationListDto> {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId, ...(unreadOnly ? { readAt: null } : {}) }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: items.map(toDto), unread };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const res = await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (!res.count && !(await this.prisma.notification.findFirst({ where: { id, userId } }))) throw Errors.notFound('Notification');
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }
}
