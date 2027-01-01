import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  LICENSE_FEATURES,
  compareVersions,
  type LicenseCheckRequest,
  type LicenseCheckResponse,
  type LicenseFeature,
  type LicensePayload,
} from '@dentclinic/shared';
import { signLicenseToken } from '@dentclinic/shared/license-token';
import type { LicenseServerConfig } from './config.js';
import type { Db } from './db.js';
import type { License, Release } from '../generated/prisma/client.js';
import { HttpError } from './http-error.js';
import type { SigningKeys } from './keys.js';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** DCL-XXXX-XXXX-XXXX-XXXX: 80 random bits in Crockford base32. */
export function generateLicenseKey(): string {
  const bytes = randomBytes(10);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return `DCL-${out.match(/.{4}/g)!.join('-')}`;
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

export function licenseFeatures(value: unknown): LicenseFeature[] {
  return Array.isArray(value) ? LICENSE_FEATURES.filter((f) => value.includes(f)) : [];
}

type LicenseState = Pick<License, 'status' | 'plan' | 'expiresAt' | 'maintenanceUntil'>;

/** Why a licence cannot be used now, or null. */
export function licenseProblem(license: LicenseState, now: Date): 'revoked' | 'suspended' | 'expired' | null {
  if (license.status === 'REVOKED') return 'revoked';
  if (license.status === 'SUSPENDED') return 'suspended';
  if (license.expiresAt && license.expiresAt.getTime() <= now.getTime()) return 'expired';
  return null;
}

/**
 * A lifetime licence may install releases published while its maintenance was paid; a
 * subscription may install any release while it is active.
 */
export function releaseEligibility(
  license: LicenseState,
  release: Pick<Release, 'publishedAt'>,
  now: Date,
): { eligible: boolean; reason: 'maintenance_expired' | 'license_inactive' | null } {
  if (licenseProblem(license, now)) return { eligible: false, reason: 'license_inactive' };
  if (license.plan === 'SUBSCRIPTION') return { eligible: true, reason: null };
  if (license.maintenanceUntil && license.maintenanceUntil.getTime() >= release.publishedAt.getTime()) {
    return { eligible: true, reason: null };
  }
  return { eligible: false, reason: 'maintenance_expired' };
}

const PROBLEM_MESSAGES = {
  revoked: 'This licence has been revoked.',
  suspended: 'This licence is suspended.',
  expired: 'This licence has expired.',
} as const;

export class LicensingService {
  constructor(
    private readonly db: Db,
    private readonly keys: SigningKeys,
    private readonly config: LicenseServerConfig,
  ) {}

  private async findLicense(key: string): Promise<License> {
    const license = await this.db.license.findUnique({ where: { keyHash: hashKey(key) } });
    if (!license) throw new HttpError(404, 'license_not_found', 'Unknown licence key.');
    return license;
  }

  /**
   * Activation and periodic check (same call). Registers the installation on first contact,
   * within the licence's installation limit, and returns a fresh signed token plus the newest
   * published release, if any.
   */
  async check(req: LicenseCheckRequest, ip: string | undefined, now = new Date()): Promise<LicenseCheckResponse> {
    const license = await this.findLicense(req.licenseKey);
    const problem = licenseProblem(license, now);
    if (problem) throw new HttpError(403, problem, PROBLEM_MESSAGES[problem]);

    const installation = await this.db.$transaction(async (tx) => {
      // Lock the licence row so two first activations cannot both pass the limit.
      await tx.$queryRaw`SELECT id FROM licenses WHERE id = ${license.id} FOR UPDATE`;
      const rows = await tx.installation.findMany({ where: { licenseId: license.id, installationId: req.installationId } });
      if (rows.some((r) => r.deactivatedAt)) {
        throw new HttpError(403, 'installation_deactivated', 'This installation was deactivated by the provider.');
      }
      const data = {
        host: req.host,
        version: req.version,
        mode: req.status.mode,
        status: { node: req.status.node, platform: req.status.platform, uptime: req.status.uptime },
        lastSeenAt: now,
      };
      const existing = rows[0];
      if (existing) return tx.installation.update({ where: { id: existing.id }, data });
      const active = await tx.installation.count({ where: { licenseId: license.id, deactivatedAt: null } });
      if (active >= license.maxInstallations) {
        throw new HttpError(409, 'installation_limit', 'This licence is already used by the allowed number of installations.');
      }
      const created = await tx.installation.create({
        data: { id: randomUUID(), licenseId: license.id, installationId: req.installationId, firstSeenAt: now, ...data },
      });
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          action: 'installation.activated',
          target: license.id,
          details: { installationId: req.installationId, host: req.host, version: req.version },
          ip: ip ?? null,
        },
      });
      return created;
    });

    const clinic = await this.db.clinic.findUniqueOrThrow({ where: { id: license.clinicId } });
    const iat = Math.floor(now.getTime() / 1000);
    const payload: LicensePayload = {
      v: 1,
      lid: license.id,
      inst: installation.installationId,
      clinic: clinic.name,
      plan: license.plan,
      features: licenseFeatures(license.features),
      maxUsers: license.maxUsers,
      maxBranches: license.maxBranches,
      expiresAt: license.expiresAt?.toISOString() ?? null,
      maintenanceUntil: license.maintenanceUntil?.toISOString() ?? null,
      iat,
      exp: iat + this.config.LICENSE_GRACE_DAYS * 86_400,
    };
    const token = signLicenseToken(payload, this.keys.privateKeyPem);

    const latest = await this.latestRelease();
    const update =
      latest && compareVersions(latest.version, req.version) > 0
        ? { manifest: latest.manifest, signature: latest.signature, ...releaseEligibility(license, latest, now) }
        : null;
    return { token, update };
  }

  async latestRelease(): Promise<Release | null> {
    const releases = await this.db.release.findMany({ where: { isPublished: true } });
    return releases.sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
  }

  /** Checks that an installation may download a release package; returns the release. */
  async packageAccess(key: string, installationId: string, version: string, now = new Date()): Promise<Release> {
    const license = await this.findLicense(key);
    const installation = await this.db.installation.findFirst({
      where: { licenseId: license.id, installationId, deactivatedAt: null },
    });
    if (!installation) throw new HttpError(403, 'installation_unknown', 'This installation is not registered for this licence.');
    const release = await this.db.release.findFirst({ where: { version, isPublished: true } });
    if (!release) throw new HttpError(404, 'release_not_found', 'No published release with this version.');
    const { eligible, reason } = releaseEligibility(license, release, now);
    if (!eligible) throw new HttpError(403, reason ?? 'not_eligible', 'This licence does not include this update.');
    return release;
  }
}
