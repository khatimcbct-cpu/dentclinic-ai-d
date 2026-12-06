import {
  PERMISSION_DEFINITIONS,
  SYSTEM_ROLES,
  WILAYAS,
  defaultPermissionsForRole,
  type SystemRoleKey,
} from '@dentclinic/shared';
import type { PrismaClient } from '../generated/prisma/client.js';

/** Default French display names for system roles (renameable by the clinic). */
export const SYSTEM_ROLE_NAMES: Record<SystemRoleKey, string> = {
  SUPER_ADMIN: 'Super administrateur',
  CLINIC_ADMIN: 'Administrateur de la clinique',
  RECEPTIONIST: 'Réceptionniste',
  DENTIST: 'Chirurgien-dentiste',
  ACCOUNTANT: 'Comptable',
  MARKETING_MANAGER: 'Responsable marketing',
  BRANCH_MANAGER: 'Responsable de cabinet',
};

/** Sequence counters used for human-readable numbers. */
export const SEQUENCE_NAMES = ['patient'] as const;

export interface SyncResult {
  permissionsCreated: string[];
  rolesCreated: string[];
}

/**
 * Idempotently synchronises reference data from code into the database:
 *  - wilayas,
 *  - the permission catalogue,
 *  - system roles,
 *  - sequence counters (created at 0 if missing, never reset).
 *
 * Default role permissions are granted only for permissions that did not exist
 * before (or roles created now), so a clinic's customisations are preserved.
 * SUPER_ADMIN always receives every permission.
 */
export async function syncReferenceData(prisma: PrismaClient): Promise<SyncResult> {
  return prisma.$transaction(async (tx) => {
    for (const w of WILAYAS) {
      await tx.wilaya.upsert({
        where: { code: w.code },
        create: { code: w.code, nameFr: w.nameFr, nameAr: w.nameAr },
        update: { nameFr: w.nameFr, nameAr: w.nameAr },
      });
    }

    const existingPerms = new Set((await tx.permission.findMany({ select: { key: true } })).map((p) => p.key));
    const permissionsCreated: string[] = [];
    for (const def of PERMISSION_DEFINITIONS) {
      if (existingPerms.has(def.key)) {
        await tx.permission.update({ where: { key: def.key }, data: { module: def.module, sensitive: def.sensitive } });
      } else {
        await tx.permission.create({ data: { key: def.key, module: def.module, sensitive: def.sensitive } });
        permissionsCreated.push(def.key);
      }
    }

    const rolesCreated: string[] = [];
    for (const key of SYSTEM_ROLES) {
      let role = await tx.role.findUnique({ where: { key } });
      const isNew = !role;
      if (!role) {
        role = await tx.role.create({ data: { key, name: SYSTEM_ROLE_NAMES[key], isSystem: true } });
        rolesCreated.push(key);
      }
      const defaults = defaultPermissionsForRole(key);
      const toGrant =
        key === 'SUPER_ADMIN' || isNew ? defaults : defaults.filter((p) => permissionsCreated.includes(p));
      if (toGrant.length > 0) {
        await tx.rolePermission.createMany({
          data: toGrant.map((permissionKey) => ({ roleId: role.id, permissionKey })),
          skipDuplicates: true,
        });
      }
    }

    for (const name of SEQUENCE_NAMES) {
      await tx.sequence.upsert({ where: { name }, create: { name, value: 0 }, update: {} });
    }

    return { permissionsCreated, rolesCreated };
  });
}
