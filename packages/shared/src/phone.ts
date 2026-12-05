/**
 * Algerian telephone number helpers.
 *
 * National numbering plan (ARPCE):
 *  - Mobile:   0 + [5|6|7] + 8 digits      → +213 5XXXXXXXX (9 digits after 213)
 *  - Landline: 0 + area code + subscriber  → +213 XXXXXXXX  (8 digits after 213, starting 2, 3 or 4)
 *  - VoIP/4G fixed lines are also 8 digits starting with 9.
 *
 * Numbers are stored in E.164 form (+213...).
 */
export type AlgerianPhoneType = 'mobile' | 'landline';

export interface NormalizedPhone {
  e164: string;
  national: string;
  type: AlgerianPhoneType;
}

const MOBILE_RE = /^[567]\d{8}$/;
const LANDLINE_RE = /^[2349]\d{7}$/;

export function normalizeAlgerianPhone(input: string): NormalizedPhone | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!/^[+\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  const hadPlus = trimmed.startsWith('+');

  if (hadPlus || digits.startsWith('00213')) {
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (!digits.startsWith('213')) return null;
    digits = digits.slice(3);
  } else if (digits.startsWith('213') && digits.length >= 11) {
    digits = digits.slice(3);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  } else {
    return null;
  }

  let type: AlgerianPhoneType;
  if (MOBILE_RE.test(digits)) type = 'mobile';
  else if (LANDLINE_RE.test(digits)) type = 'landline';
  else return null;

  return { e164: `+213${digits}`, national: `0${digits}`, type };
}

export function isValidAlgerianPhone(input: string): boolean {
  return normalizeAlgerianPhone(input) !== null;
}

/** Formats an E.164 Algerian number for display, e.g. 0550 12 34 56 or 021 23 45 67. */
export function formatAlgerianPhone(input: string): string {
  const n = normalizeAlgerianPhone(input);
  if (!n) return input;
  const d = n.national;
  if (n.type === 'mobile') {
    return `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`;
  }
  return `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
}
