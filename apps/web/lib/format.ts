import { DEFAULT_TIMEZONE, formatAlgerianPhone, type Locale } from '@dentclinic/shared';

/** Western digits are used in every language, as is customary in Algeria. */
const intlLocale: Record<Locale, string> = { fr: 'fr-DZ', ar: 'ar-DZ-u-nu-latn', en: 'en-GB' };

function parts(iso: string | Date, opts: Intl.DateTimeFormatOptions) {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: DEFAULT_TIMEZONE, hourCycle: 'h23', ...opts })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
}

/** DD/MM/YYYY in the clinic timezone (Africa/Algiers). */
export function formatDate(iso: string | Date): string {
  const p = parts(iso, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${p.day}/${p.month}/${p.year}`;
}

/** DD/MM/YYYY HH:mm in the clinic timezone. */
export function formatDateTime(iso: string | Date): string {
  const p = parts(iso, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Formats a YYYY-MM-DD calendar date as DD/MM (no timezone conversion). */
export function formatIsoDay(isoDate: string, withYear = false): string {
  const [y, m, d] = isoDate.split('-');
  return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
}

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale[locale]).format(value);
}

/** Amounts in Algerian dinars, e.g. "12 500,00 DA". */
export function formatDzd(value: number, locale: Locale): string {
  const n = new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  return locale === 'ar' ? `${n} د.ج` : `${n} DA`;
}

export function formatPhone(e164: string | null | undefined): string {
  return e164 ? formatAlgerianPhone(e164) : '—';
}

/** Today's date (YYYY-MM-DD) in the clinic timezone. */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type RangePreset = 'today' | 'last7' | 'last30' | 'thisMonth';

export function presetRange(preset: RangePreset, now = new Date()): { from: string; to: string } {
  const today = todayIso(now);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

/** Weekday name of a YYYY-MM-DD calendar date, e.g. "lundi" / "الاثنين". */
export function formatWeekday(isoDate: string, locale: Locale, style: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(intlLocale[locale], { weekday: style, timeZone: 'UTC' }).format(new Date(`${isoDate}T12:00:00Z`));
}

/** Full calendar date, e.g. "lundi 7 décembre 2026". */
export function formatLongDate(isoDate: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );
}
