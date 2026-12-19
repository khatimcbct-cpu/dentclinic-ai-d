import { setFormatLocale } from '../lib/format';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'fr' | 'ar';
export interface Bilingual {
  fr: string;
  ar: string;
}

interface I18nValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  setLang: (l: Lang) => void;
  /** Inline bilingual string: L('Bonjour', 'مرحبا') */
  L: (fr: string, ar: string) => string;
  /** Resolve a bilingual label object */
  tl: (b: Bilingual | undefined) => string;
  locale: string;
}

const STORAGE_KEY = 'dzwm-lang';
const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'fr'));

  setFormatLocale(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const setLang = useCallback((l: Lang) => setLangState(l), []);
  const L = useCallback((fr: string, ar: string) => (lang === 'ar' ? ar : fr), [lang]);
  const tl = useCallback((b: Bilingual | undefined) => (b ? (lang === 'ar' ? b.ar : b.fr) : ''), [lang]);

  const value = useMemo<I18nValue>(
    () => ({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', setLang, L, tl, locale: lang === 'ar' ? 'ar-DZ' : 'fr-FR' }),
    [lang, setLang, L, tl],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
