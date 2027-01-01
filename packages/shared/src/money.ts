/**
 * Money helpers. Amounts travel through the API and are computed as integer **centimes**
 * (1 DZD = 100 centimes), so no floating-point rounding can ever affect a total.
 * The database stores DECIMAL(12,2).
 */

/** Largest amount accepted anywhere: 9 999 999 999.99 DZD fits DECIMAL(12,2). */
export const MAX_AMOUNT_CENTS = 999_999_999_999;

/**
 * Parses an amount typed by a user ("1500", "1 500,50", "1500.5", "1.500,50") into centimes.
 * Returns null for anything that is not a non-negative amount with at most 2 decimals.
 */
export function parseAmount(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return null;
    const cents = Math.round(input * 100);
    // Reject more than 2 decimals (e.g. 1.005) instead of silently rounding.
    if (Math.abs(cents / 100 - input) > 1e-9) return null;
    return cents <= MAX_AMOUNT_CENTS ? cents : null;
  }
  let s = input.trim().replace(/[\s\u00a0\u202f]/g, '').replace(/(DZD|DA|د\.ج)$/i, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    // The last separator is the decimal one; the other groups thousands.
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const groupSep = decimalSep === ',' ? '.' : ',';
    s = s.split(groupSep).join('').replace(decimalSep, '.');
  } else if (lastComma !== -1) {
    s = s.replace(',', '.');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.') as [string, string?];
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(cents) && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/** "1234.50" — plain decimal string (for DECIMAL columns and CSV). */
export function centsToDecimalString(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Converts a DECIMAL value read from the database ("1234.5", Decimal object) to centimes. */
export function decimalToCents(value: { toString(): string } | string | number): number {
  const s = typeof value === 'number' ? value.toFixed(2) : value.toString();
  const m = /^(-)?(\d+)(?:\.(\d{1,}))?$/.exec(s.trim());
  if (!m) throw new Error(`Invalid decimal amount: ${s}`);
  const frac = ((m[3] ?? '') + '00').slice(0, 2);
  const cents = Number(m[2]) * 100 + Number(frac);
  return m[1] ? -cents : cents;
}

/** Formats centimes for display, e.g. "1 500,00 DA" (fr), "1,500.00 DZD" (en). */
export function formatAmount(cents: number, locale: 'fr' | 'ar' | 'en' = 'fr', withCurrency = true): string {
  const tag = locale === 'ar' ? 'ar-DZ-u-nu-latn' : locale === 'en' ? 'en-GB' : 'fr-DZ';
  const n = new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
  if (!withCurrency) return n;
  return locale === 'fr' ? `${n} DA` : locale === 'ar' ? `${n} د.ج` : `${n} DZD`;
}

export interface LineAmounts {
  quantity: number;
  unitPrice: number;
  discount: number;
}

/** Line total in centimes; the discount cannot exceed the gross amount. */
export function lineTotal(line: LineAmounts): number {
  return Math.max(0, line.quantity * line.unitPrice - line.discount);
}

/** Invoice totals in centimes. */
export function invoiceTotals(lines: LineAmounts[], discount: number): { subtotal: number; discount: number; total: number } {
  const subtotal = lines.reduce((sum, l) => sum + lineTotal(l), 0);
  return { subtotal, discount, total: subtotal - discount };
}

export type PaymentState = 'UNPAID' | 'PARTIAL' | 'PAID';

export function paymentState(total: number, paid: number): PaymentState {
  if (paid <= 0) return total === 0 ? 'PAID' : 'UNPAID';
  return paid >= total ? 'PAID' : 'PARTIAL';
}
