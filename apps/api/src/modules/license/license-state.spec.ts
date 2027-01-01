import type { LicensePayload } from '@dentclinic/shared';
import { evaluateLicense, type LicenseInputs } from './license-state.js';

const now = new Date('2027-06-15T10:00:00Z');
const day = 86_400_000;
const payload: LicensePayload = {
  v: 1,
  lid: 'l1',
  inst: '0b6f2a4e-6c1d-4f7e-9b1a-2c3d4e5f6a7b',
  clinic: 'El Amel',
  plan: 'LIFETIME',
  features: ['whatsapp'],
  maxUsers: null,
  maxBranches: null,
  expiresAt: null,
  maintenanceUntil: null,
  iat: now.getTime() / 1000 - 86_400,
  exp: now.getTime() / 1000 + 29 * 86_400,
};
const base: LicenseInputs = {
  configured: true,
  payload: null,
  trialStartedAt: new Date(now.getTime() - 10 * day),
  blocked: null,
  lastCheckAt: null,
  lastSuccessAt: null,
  lastError: null,
};

describe('evaluateLicense', () => {
  it('enforces nothing when licensing is not configured in the package', () => {
    const r = evaluateLicense({ ...base, configured: false, blocked: 'revoked' }, now);
    expect(r.mode).toBe('UNCONFIGURED');
    expect(r.features).toEqual(['whatsapp', 'ai', 'telephony', 'marketing']);
  });

  it('gives a 30-day trial with every option, then read-only', () => {
    const trial = evaluateLicense(base, now);
    expect(trial.mode).toBe('TRIAL');
    expect(trial.trialEndsAt?.toISOString()).toBe(new Date(base.trialStartedAt.getTime() + 30 * day).toISOString());
    const over = evaluateLicense({ ...base, trialStartedAt: new Date(now.getTime() - 31 * day) }, now);
    expect([over.mode, over.reason, over.features]).toEqual(['READ_ONLY', 'trial_over', []]);
  });

  it('is active with the licensed options only', () => {
    const r = evaluateLicense({ ...base, payload, lastCheckAt: now, lastSuccessAt: now }, now);
    expect([r.mode, r.features]).toEqual(['ACTIVE', ['whatsapp']]);
  });

  it('keeps working offline until the token expires (grace), then read-only', () => {
    const offline = { ...base, payload, lastSuccessAt: new Date(now.getTime() - 5 * day), lastCheckAt: now, lastError: 'unreachable' };
    expect(evaluateLicense(offline, now).mode).toBe('GRACE');
    const late = new Date(payload.exp * 1000 + 1000);
    expect(evaluateLicense(offline, late)).toMatchObject({ mode: 'READ_ONLY', reason: 'offline_too_long' });
  });

  it('goes read-only when the server refuses the licence or the subscription has ended', () => {
    expect(evaluateLicense({ ...base, payload, blocked: 'revoked' }, now)).toMatchObject({ mode: 'READ_ONLY', reason: 'revoked' });
    const ended = { ...payload, plan: 'SUBSCRIPTION' as const, expiresAt: '2027-06-01T00:00:00.000Z' };
    expect(evaluateLicense({ ...base, payload: ended }, now)).toMatchObject({ mode: 'READ_ONLY', reason: 'license_expired' });
  });
});
