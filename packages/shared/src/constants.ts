/** Localisation defaults for the Algerian market. */
export const SUPPORTED_LOCALES = ['fr', 'ar', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'fr';
export const RTL_LOCALES: readonly Locale[] = ['ar'];

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function localeDirection(locale: Locale): 'rtl' | 'ltr' {
  return RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr';
}

export const DEFAULT_TIMEZONE = 'Africa/Algiers';
export const DEFAULT_CURRENCY = 'DZD';
export const DEFAULT_DATE_FORMAT = 'DD/MM/YYYY';
export const ALGERIA_COUNTRY_CODE = '213';

/** Payment methods available in Algeria. Online methods require an authorised provider integration. */
export const PAYMENT_METHODS = ['CASH', 'CIB', 'EDAHABIA', 'CCP', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Cookie names shared between the API and the web front-end. */
export const SESSION_COOKIE = 'dc_session';
export const CSRF_COOKIE = 'dc_csrf';
export const CSRF_HEADER = 'x-csrf-token';
export const LOCALE_COOKIE = 'dc_locale';

/** Application version, reported by /health and Swagger. Kept equal to package.json by a unit test. */
export const APP_VERSION = '1.0.1';
