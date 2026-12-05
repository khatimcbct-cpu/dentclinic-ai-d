'use client';
import type { Locale } from '@dentclinic/shared';
import { localeDirection, LOCALE_COOKIE } from '@dentclinic/shared';
import { translate, type MessageKey, type Messages } from '@dentclinic/translations';
import { createContext, useCallback, useContext, useMemo } from 'react';

export type TFunction = (key: MessageKey, vars?: Record<string, string | number>) => string;

interface I18nValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  t: TFunction;
  /** For keys built at runtime (API error codes, permission keys…). */
  tDynamic: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: React.ReactNode }) {
  const tDynamic = useCallback((key: string, vars?: Record<string, string | number>) => translate(messages, key, vars), [messages]);
  const value = useMemo<I18nValue>(
    () => ({ locale, dir: localeDirection(locale), t: tDynamic as TFunction, tDynamic }),
    [locale, tDynamic],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

export function writeLocaleCookie(locale: Locale): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
