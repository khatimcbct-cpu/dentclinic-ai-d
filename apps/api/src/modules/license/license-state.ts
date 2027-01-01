import { LICENSE_FEATURES, TRIAL_DAYS, type LicenseFeature, type LicenseMode, type LicensePayload } from '@dentclinic/shared';

export interface LicenseInputs {
  configured: boolean;
  /** Verified token payload for this installation, or null. */
  payload: LicensePayload | null;
  trialStartedAt: Date;
  /** Refusal returned by the licence server at the last check (revoked, suspended, ...). */
  blocked: string | null;
  lastCheckAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
}

export interface LicenseEvaluation {
  mode: LicenseMode;
  reason: string | null;
  features: LicenseFeature[];
  trialEndsAt: Date | null;
}

const ALL = [...LICENSE_FEATURES];

/**
 * Decides the licence mode from the stored state. Pure, so that every case is unit-tested.
 * A failed connection never blocks the clinic at once: the signed token keeps working until it
 * expires (the offline grace period chosen by the provider, 30 days by default).
 */
export function evaluateLicense(i: LicenseInputs, now: Date): LicenseEvaluation {
  if (!i.configured) return { mode: 'UNCONFIGURED', reason: null, features: ALL, trialEndsAt: null };
  const trialEndsAt = new Date(i.trialStartedAt.getTime() + TRIAL_DAYS * 86_400_000);
  if (i.blocked) return { mode: 'READ_ONLY', reason: i.blocked, features: [], trialEndsAt: null };
  if (i.payload) {
    if (i.payload.expiresAt && new Date(i.payload.expiresAt).getTime() <= now.getTime()) {
      return { mode: 'READ_ONLY', reason: 'license_expired', features: [], trialEndsAt: null };
    }
    if (i.payload.exp * 1000 <= now.getTime()) {
      return { mode: 'READ_ONLY', reason: 'offline_too_long', features: [], trialEndsAt: null };
    }
    const offline = !!i.lastError && !!i.lastCheckAt && (!i.lastSuccessAt || i.lastCheckAt > i.lastSuccessAt);
    return { mode: offline ? 'GRACE' : 'ACTIVE', reason: null, features: i.payload.features, trialEndsAt: null };
  }
  if (trialEndsAt.getTime() > now.getTime()) return { mode: 'TRIAL', reason: null, features: ALL, trialEndsAt };
  return { mode: 'READ_ONLY', reason: 'trial_over', features: [], trialEndsAt };
}
