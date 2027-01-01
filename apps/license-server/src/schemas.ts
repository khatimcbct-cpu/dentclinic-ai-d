import { LICENSE_FEATURES, LICENSE_PLANS } from '@dentclinic/shared';
import { z } from 'zod';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

/** YYYY-MM-DD → start of that day in UTC, or null. */
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ')
  .nullish()
  .transform((v) => (v ? new Date(`${v}T00:00:00.000Z`) : null));

export const setupSchema = z.object({
  token: z.string().trim().min(1).max(100),
  name: z.string().trim().min(2).max(120),
  email: z.email().max(190).transform((e) => e.toLowerCase()),
  password: z.string().min(12, 'Au moins 12 caractères').max(200),
});

export const loginSchema = z.object({
  email: z.email().max(190).transform((e) => e.toLowerCase()),
  password: z.string().min(1).max(200),
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(12, 'Au moins 12 caractères').max(200),
});

export const clinicSchema = z.object({
  name: z.string().trim().min(2).max(200),
  contactName: optionalText(120),
  phone: optionalText(30),
  email: z
    .email()
    .max(190)
    .nullish()
    .or(z.literal(''))
    .transform((v) => (v ? v.toLowerCase() : null)),
  wilayaCode: z.coerce.number().int().min(1).max(69).nullish().transform((v) => v ?? null),
  notes: optionalText(2000),
});

const limit = z.coerce.number().int().min(1).max(10_000).nullish().transform((v) => v ?? null);

export const licenseSchema = z
  .object({
    plan: z.enum(LICENSE_PLANS),
    features: z.array(z.enum(LICENSE_FEATURES)).max(LICENSE_FEATURES.length),
    maxUsers: limit,
    maxBranches: limit,
    maxInstallations: z.coerce.number().int().min(1).max(20).default(1),
    expiresAt: optionalDate,
    maintenanceUntil: optionalDate,
    notes: optionalText(2000),
  })
  .refine((l) => l.plan !== 'SUBSCRIPTION' || l.expiresAt, { path: ['expiresAt'], message: "Date de fin obligatoire pour un abonnement" })
  .transform((l) => ({ ...l, features: [...new Set(l.features)], expiresAt: l.plan === 'LIFETIME' ? null : l.expiresAt }));

export const createLicenseSchema = z.object({ clinicId: z.uuid() }).and(licenseSchema);

export const licenseStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'REVOKED']),
  reason: optionalText(500),
});

export const releaseSchema = z.object({
  fileName: z.string().regex(/^dentclinic-\d+\.\d+\.\d+\.tar\.gz$/, 'Nom de fichier attendu : dentclinic-X.Y.Z.tar.gz'),
  notes: z.string().trim().max(5000).default(''),
});
