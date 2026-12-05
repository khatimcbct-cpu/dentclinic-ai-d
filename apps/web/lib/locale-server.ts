import 'server-only';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from '@dentclinic/shared';
import { cookies } from 'next/headers';

/** Locale for server rendering: the user's cookie, otherwise French (default). */
export async function getRequestLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
