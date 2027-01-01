import { Prisma } from '@dentclinic/database';
import { centsToDecimalString, decimalToCents } from '@dentclinic/shared';
import type { AuthContext } from '../../common/request-context.js';
import type { Tx } from '../../prisma/prisma.service.js';

/** DECIMAL column → integer centimes. */
export const cents = (d: Prisma.Decimal | null | undefined): number => (d ? decimalToCents(d.toString()) : 0);

/** Integer centimes → DECIMAL value (exact, built from a string). */
export const dec = (c: number): Prisma.Decimal => new Prisma.Decimal(centsToDecimalString(c));

/** DATE column value for a local calendar day (stored at UTC midnight, like dates of birth). */
export const dbDate = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
export const isoFromDbDate = (d: Date): string => d.toISOString().slice(0, 10);

export const fullName = (u: { firstName: string; lastName: string } | null | undefined): string | null =>
  u ? `${u.firstName} ${u.lastName}` : null;
export const patientName = (p: { firstName: string; lastName: string }): string => `${p.lastName} ${p.firstName}`;

/** Branch filter for finance rows: users limited to some branches only see those branches. */
export function branchWhere(auth: AuthContext, branchId?: string | null): { branchId?: string | { in: string[] } } {
  if (branchId) return { branchId };
  if (auth.isSuperAdmin || auth.user.allBranches) return {};
  return { branchId: { in: auth.branchIds } };
}

export function canUseBranch(auth: AuthContext, branchId: string): boolean {
  return auth.isSuperAdmin || auth.user.allBranches || auth.branchIds.includes(branchId);
}

/**
 * Next value of a gap-free counter, inside the caller's transaction. The upsert locks the row
 * until commit, so concurrent issuers wait; a rollback also rolls the counter back.
 */
export async function nextSequence(tx: Tx, name: string): Promise<number> {
  await tx.$executeRaw`INSERT INTO sequences (name, value, updated_at) VALUES (${name}, 1, NOW(3)) ON DUPLICATE KEY UPDATE value = value + 1, updated_at = NOW(3)`;
  const rows = await tx.$queryRaw<{ value: number | bigint }[]>`SELECT value FROM sequences WHERE name = ${name}`;
  return Number(rows[0]!.value);
}

/** e.g. F2027-00042 */
export const documentNumber = (prefix: string, year: string, n: number): string => `${prefix}${year}-${String(n).padStart(5, '0')}`;
