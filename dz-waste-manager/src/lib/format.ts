import type { Employee } from '../types';

let currentLocale = 'fr-FR';
let currentLang: 'fr' | 'ar' = 'fr';
export const setFormatLocale = (lang: 'fr' | 'ar') => {
  currentLang = lang;
  currentLocale = lang === 'ar' ? 'ar-DZ-u-nu-latn' : 'fr-FR';
};
let prefs: { dateFormat: 'dd/mm/yyyy' | 'yyyy-mm-dd'; weightUnit: 'kg' | 't' } = { dateFormat: 'dd/mm/yyyy', weightUnit: 't' };
/** Display preferences from Settings (date format, preferred weight unit) */
export const setFormatPrefs = (p: Partial<typeof prefs>) => {
  prefs = { ...prefs, ...p };
};
const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const fmtNumber = (n: number, digits = 0) =>
  new Intl.NumberFormat(currentLocale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(Number.isFinite(n) ? n : 0);

export const fmtDZD = (n: number) => `${fmtNumber(Math.round(n))} ${currentLang === 'ar' ? 'د.ج' : 'DZD'}`;

export const fmtCompactDZD = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${fmtNumber(n / 1_000_000, 2)} M ${currentLang === 'ar' ? 'د.ج' : 'DZD'}`;
  if (abs >= 10_000) return `${fmtNumber(n / 1000, 0)} k ${currentLang === 'ar' ? 'د.ج' : 'DZD'}`;
  return fmtDZD(n);
};

export const unitKg = () => (currentLang === 'ar' ? 'كغ' : 'kg');
export const unitT = () => (currentLang === 'ar' ? 'طن' : 't');

/** Weight: kg below one tonne, tonnes above */
export const fmtWeight = (kg: number) => (prefs.weightUnit === 't' && Math.abs(kg) >= 1000 ? `${fmtNumber(kg / 1000, 2)} ${unitT()}` : `${fmtNumber(kg)} ${unitKg()}`);
export const fmtKg = (kg: number) => `${fmtNumber(kg)} ${unitKg()}`;
export const fmtTons = (kg: number, d = 1) => `${fmtNumber(kg / 1000, d)} ${unitT()}`;

export const fmtDate = (d?: string | Date) => {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T00:00:00' : d) : d;
  if (prefs.dateFormat === 'yyyy-mm-dd') return isoDate(date);
  return new Intl.DateTimeFormat(currentLocale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
};
export const fmtDateLong = (d?: string | Date) => {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T00:00:00' : d) : d;
  return new Intl.DateTimeFormat(currentLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
};
export const fmtDateTime = (d?: string | Date) => {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (prefs.dateFormat === 'yyyy-mm-dd') return `${isoDate(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return new Intl.DateTimeFormat(currentLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
};
export const fmtMonth = (d: Date) => new Intl.DateTimeFormat(currentLocale, { month: 'short', year: '2-digit' }).format(d);

export const fmtRelative = (d: string) => {
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(currentLocale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(-Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  return rtf.format(-Math.round(diff / 86400), 'day');
};

export const fullName = (e?: Pick<Employee, 'firstName' | 'lastName'>) => (e ? `${e.firstName} ${e.lastName}` : '—');
export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

export const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const ymdOffset = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const daysUntil = (ymd: string) => Math.round((new Date(ymd + 'T00:00:00').getTime() - new Date(todayYmd() + 'T00:00:00').getTime()) / 86_400_000);
export const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
