import { createHmac } from 'node:crypto';
import { safeEqual } from '../../common/utils/crypto.js';

/** Maximum clock difference accepted for signed events (replay protection). */
export const SIGNATURE_TOLERANCE_S = 300;

/** Hex HMAC-SHA256 of "<timestamp>.<raw body>", as a PBX script computes it. */
export function signTelephonyEvent(secret: string, timestamp: string, rawBody: Buffer | string): string {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
}

/**
 * Accepts either a signature (X-DentClinic-Timestamp + X-DentClinic-Signature: sha256=<hex>)
 * or, for PBX webhook features that can only send a fixed header, Authorization: Bearer <secret>.
 */
export function verifyTelephonyRequest(
  secret: string,
  rawBody: Buffer,
  headers: { timestamp?: string; signature?: string; authorization?: string },
  nowMs = Date.now(),
): boolean {
  if (headers.signature && headers.timestamp) {
    if (!/^\d{9,11}$/.test(headers.timestamp)) return false;
    if (Math.abs(nowMs / 1000 - Number(headers.timestamp)) > SIGNATURE_TOLERANCE_S) return false;
    const given = headers.signature.replace(/^sha256=/, '');
    return safeEqual(given, signTelephonyEvent(secret, headers.timestamp, rawBody));
  }
  const bearer = headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return bearer ? safeEqual(bearer, secret) : false;
}
