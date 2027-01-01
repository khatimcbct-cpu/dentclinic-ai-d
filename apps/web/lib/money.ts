import { parseAmount, type Locale } from '@dentclinic/shared';
import { formatDzd } from './format';

/** Displays an amount in centimes (the API's unit) as dinars, e.g. "12 500,00 DA". */
export function formatCents(cents: number, locale: Locale): string {
  return formatDzd(cents / 100, locale);
}

/** Value for an amount input field ("" for zero when `blankZero`). */
export function centsToInput(cents: number | null | undefined, blankZero = false): string {
  if (cents === null || cents === undefined || (blankZero && cents === 0)) return '';
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac ? `${whole},${String(frac).padStart(2, '0')}` : String(whole);
}

/** Parses an amount typed by the user into centimes; NaN marks an invalid entry (the schema rejects it). */
export function inputToCents(value: string): number {
  if (!value.trim()) return 0;
  return parseAmount(value) ?? Number.NaN;
}
