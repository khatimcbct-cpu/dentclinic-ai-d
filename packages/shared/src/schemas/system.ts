import { z } from 'zod';

/**
 * Licensing, updates and backups (Phase 7).
 *
 * The licence server (apps/license-server) signs licence tokens with Ed25519; each installation
 * verifies them offline with the public key from its license.json. Only technical data travels
 * between an installation and the licence server: installation ID, licence key, version, licence
 * mode, Node.js version and uptime. Never patient or health data.
 */

/** Paid options a licence can include. The trial period includes all of them. */
export const LICENSE_FEATURES = ['whatsapp', 'ai', 'telephony', 'marketing'] as const;
export type LicenseFeature = (typeof LICENSE_FEATURES)[number];

/** LIFETIME: never expires, updates while maintenance is paid. SUBSCRIPTION: ends at expiresAt. */
export const LICENSE_PLANS = ['LIFETIME', 'SUBSCRIPTION'] as const;
export type LicensePlan = (typeof LICENSE_PLANS)[number];

/**
 * UNCONFIGURED: this package has no licence server settings (license.json empty): nothing is enforced.
 * TRIAL: no licence yet, within the trial period. ACTIVE: valid token, last check succeeded.
 * GRACE: valid token but the licence server could not be reached at the last check.
 * READ_ONLY: trial over, token expired, licence expired, suspended or revoked. Records stay
 * readable and exportable; changes are refused.
 */
export const LICENSE_MODES = ['UNCONFIGURED', 'TRIAL', 'ACTIVE', 'GRACE', 'READ_ONLY'] as const;
export type LicenseMode = (typeof LICENSE_MODES)[number];

export const TRIAL_DAYS = 30;

/** DCL-XXXX-XXXX-XXXX-XXXX, Crockford base32 (no I, L, O, U). */
export const LICENSE_KEY_PATTERN = /^DCL(-[0-9A-HJKMNP-TV-Z]{4}){4}$/;

export function normalizeLicenseKey(input: string): string {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^DCL/, '');
  const chunks = raw.match(/.{1,4}/g) ?? [];
  return ['DCL', ...chunks].join('-');
}

export const licenseKeySchema = z
  .string()
  .trim()
  .min(1, 'errors.fieldRequired')
  .max(40)
  .transform(normalizeLicenseKey)
  .refine((k) => LICENSE_KEY_PATTERN.test(k), 'errors.licenseKeyFormat');

export const activateLicenseSchema = z.object({ licenseKey: licenseKeySchema });
export type ActivateLicenseInput = z.infer<typeof activateLicenseSchema>;

/** Content of a signed licence token. */
export const licensePayloadSchema = z.object({
  v: z.literal(1),
  /** Licence ID on the licence server. */
  lid: z.string().min(1).max(64),
  /** Installation the token was issued to. */
  inst: z.uuid(),
  clinic: z.string().max(200),
  plan: z.enum(LICENSE_PLANS),
  features: z.array(z.enum(LICENSE_FEATURES)),
  maxUsers: z.number().int().positive().nullable(),
  maxBranches: z.number().int().positive().nullable(),
  /** Licence end (SUBSCRIPTION) or null (LIFETIME). ISO date-time. */
  expiresAt: z.iso.datetime().nullable(),
  /** Updates published up to this date may be installed. */
  maintenanceUntil: z.iso.datetime().nullable(),
  /** Issued at / token expiry, Unix seconds. exp - iat is the offline grace period. */
  iat: z.number().int(),
  exp: z.number().int(),
});
export type LicensePayload = z.infer<typeof licensePayloadSchema>;

/** Technical status an installation reports. Nothing else is accepted by the licence server. */
export const installationStatusSchema = z.object({
  mode: z.enum(LICENSE_MODES),
  node: z.string().max(40),
  platform: z.string().max(40),
  uptime: z.number().int().min(0),
});
export type InstallationStatus = z.infer<typeof installationStatusSchema>;

export const licenseCheckRequestSchema = z.object({
  licenseKey: licenseKeySchema,
  installationId: z.uuid(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  /** Host name of the installation (no path, no query), to recognise it in the provider's list. */
  host: z.string().max(253).nullable(),
  status: installationStatusSchema,
});
export type LicenseCheckRequest = z.infer<typeof licenseCheckRequestSchema>;

/** Release description signed by the licence server. */
export const releaseManifestSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  publishedAt: z.iso.datetime(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().positive(),
  notes: z.string().max(5000),
});
export type ReleaseManifest = z.infer<typeof releaseManifestSchema>;

export const licenseCheckResponseSchema = z.object({
  token: z.string().max(4000),
  update: z
    .object({
      manifest: z.string().max(8000),
      signature: z.string().max(200),
      eligible: z.boolean(),
      /** Why the update may not be installed (maintenance expired). */
      reason: z.enum(['maintenance_expired', 'license_inactive']).nullable(),
    })
    .nullable(),
});
export type LicenseCheckResponse = z.infer<typeof licenseCheckResponseSchema>;

/** Numeric comparison of x.y.z versions: negative when a < b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

// ───────────────────────── Installation side (web ↔ API) ─────────────────────────

export interface LicenseStatusDto {
  mode: LicenseMode;
  /** Why the installation is read-only (trial_over, expired, license_expired, suspended, revoked, invalid). */
  reason: string | null;
  configured: boolean;
  serverHost: string | null;
  installationId: string;
  version: string;
  trialEndsAt: string | null;
  license: {
    clinic: string;
    plan: LicensePlan;
    keyHint: string;
    expiresAt: string | null;
    maintenanceUntil: string | null;
    maxUsers: number | null;
    maxBranches: number | null;
  } | null;
  /** Features usable now (all of them in UNCONFIGURED and TRIAL, none in READ_ONLY). */
  features: LicenseFeature[];
  tokenExpiresAt: string | null;
  lastCheckAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  usage: { users: number; branches: number };
}

/** What every signed-in user sees (banner, hidden options): GET /license/summary. */
export type LicenseSummaryDto = Pick<LicenseStatusDto, 'mode' | 'reason' | 'features' | 'trialEndsAt' | 'tokenExpiresAt'> & { maintenance: boolean };

export const UPDATE_STATUSES = [
  'idle',
  'downloading',
  'verifying',
  'backing_up',
  'installing',
  'restarting',
  'completed',
  'failed',
  'rolled_back',
] as const;
export type UpdateStatus = (typeof UPDATE_STATUSES)[number];

export interface UpdateStateDto {
  status: UpdateStatus;
  from: string | null;
  to: string | null;
  /** Bytes downloaded / total while downloading. */
  progress: { done: number; total: number } | null;
  error: string | null;
  backup: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface UpdateOverviewDto {
  supported: boolean;
  /** Why in-app updates are unavailable (development build, licensing not configured). */
  unsupportedReason: string | null;
  current: string;
  available: {
    version: string;
    publishedAt: string;
    notes: string;
    size: number;
    eligible: boolean;
    reason: string | null;
  } | null;
  state: UpdateStateDto;
  history: { from: string; to: string; status: 'completed' | 'rolled_back' | 'failed'; at: string; error: string | null }[];
  pendingMigrations: string[] | null;
}

export const installUpdateSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  password: z.string().min(1, 'errors.fieldRequired').max(200),
});
export type InstallUpdateInput = z.infer<typeof installUpdateSchema>;

export const BACKUP_KINDS = ['manual', 'auto', 'pre-update', 'pre-restore'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

/** dentclinic-<kind>-<YYYYMMDD-HHMMSS>[-<version>].sql.gz — anything else is rejected (no path traversal). */
export const BACKUP_NAME_PATTERN = /^dentclinic-(manual|auto|pre-update|pre-restore)-\d{8}-\d{6}(-[0-9.]+)?\.sql\.gz$/;

export const backupNameSchema = z.string().regex(BACKUP_NAME_PATTERN, 'errors.backupNotFound');

export interface BackupDto {
  name: string;
  kind: BackupKind;
  size: number;
  createdAt: string;
}

export interface BackupOverviewDto {
  backups: BackupDto[];
  autoDaily: boolean;
  keepAuto: number;
  lastAutoAt: string | null;
  lastError: string | null;
  running: boolean;
}

export const backupSettingsSchema = z.object({ autoDaily: z.boolean() });
export type BackupSettingsInput = z.infer<typeof backupSettingsSchema>;

export const passwordConfirmSchema = z.object({ password: z.string().min(1, 'errors.fieldRequired').max(200) });
export type PasswordConfirmInput = z.infer<typeof passwordConfirmSchema>;

export const restoreBackupSchema = z.object({
  password: z.string().min(1, 'errors.fieldRequired').max(200),
  /** The user ticks "I understand that current data will be replaced". */
  confirm: z.literal(true, 'errors.fieldRequired'),
});
export type RestoreBackupInput = z.infer<typeof restoreBackupSchema>;
