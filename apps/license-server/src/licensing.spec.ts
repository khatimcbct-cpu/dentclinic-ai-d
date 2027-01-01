import { LICENSE_KEY_PATTERN } from '@dentclinic/shared';
import { generateLicenseKey, licenseFeatures, licenseProblem, releaseEligibility } from './licensing.js';

const now = new Date('2027-06-01T00:00:00Z');
const base = { status: 'ACTIVE', plan: 'LIFETIME', expiresAt: null, maintenanceUntil: null } as const;

describe('licence keys', () => {
  it('generates distinct keys in the DCL format', () => {
    const keys = new Set(Array.from({ length: 200 }, generateLicenseKey));
    expect(keys.size).toBe(200);
    for (const k of keys) expect(k).toMatch(LICENSE_KEY_PATTERN);
  });

  it('keeps only known features', () => {
    expect(licenseFeatures(['ai', 'bogus', 'whatsapp'])).toEqual(['whatsapp', 'ai']);
    expect(licenseFeatures(null)).toEqual([]);
  });
});

describe('licence state', () => {
  it('reports revoked, suspended and expired licences', () => {
    expect(licenseProblem(base, now)).toBeNull();
    expect(licenseProblem({ ...base, status: 'REVOKED' }, now)).toBe('revoked');
    expect(licenseProblem({ ...base, status: 'SUSPENDED' }, now)).toBe('suspended');
    expect(licenseProblem({ ...base, plan: 'SUBSCRIPTION', expiresAt: new Date('2027-05-31T23:59:59Z') }, now)).toBe('expired');
  });

  it('lets a lifetime licence install releases published during its maintenance only', () => {
    const lic = { ...base, maintenanceUntil: new Date('2027-03-01T00:00:00Z') };
    expect(releaseEligibility(lic, { publishedAt: new Date('2027-02-15T00:00:00Z') }, now)).toEqual({ eligible: true, reason: null });
    expect(releaseEligibility(lic, { publishedAt: new Date('2027-04-01T00:00:00Z') }, now)).toEqual({
      eligible: false,
      reason: 'maintenance_expired',
    });
    expect(releaseEligibility(base, { publishedAt: new Date('2027-01-01T00:00:00Z') }, now).eligible).toBe(false);
  });

  it('lets an active subscription install any release, and nothing once inactive', () => {
    const sub = { ...base, plan: 'SUBSCRIPTION', expiresAt: new Date('2028-01-01T00:00:00Z') } as const;
    expect(releaseEligibility(sub, { publishedAt: new Date('2027-05-01T00:00:00Z') }, now).eligible).toBe(true);
    expect(releaseEligibility({ ...sub, status: 'SUSPENDED' }, { publishedAt: now }, now)).toEqual({
      eligible: false,
      reason: 'license_inactive',
    });
  });
});
