'use client';
import type { LicenseFeature, LicenseSummaryDto } from '@dentclinic/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const LICENSE_SUMMARY_KEY = ['license', 'summary'] as const;

/** Licence mode of the installation, for every signed-in user (banner, hidden options). */
export function useLicenseSummary() {
  return useQuery({
    queryKey: LICENSE_SUMMARY_KEY,
    queryFn: () => api<LicenseSummaryDto>('/license/summary'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}

/**
 * Whether an option can be offered. A read-only installation keeps every page visible (records
 * stay readable); an active licence hides the options it does not include.
 */
export function featureOffered(summary: LicenseSummaryDto | undefined, feature: LicenseFeature): boolean {
  if (!summary || summary.mode === 'READ_ONLY') return true;
  return summary.features.includes(feature);
}

const UNITS = { fr: ['o', 'Ko', 'Mo', 'Go'], en: ['B', 'KB', 'MB', 'GB'], ar: ['بايت', 'ك.ب', 'م.ب', 'غ.ب'] } as const;

export function formatBytes(n: number, locale: 'fr' | 'en' | 'ar'): string {
  let v = n;
  let i = 0;
  while (v >= 1024 && i < 3) {
    v /= 1024;
    i++;
  }
  const number = new Intl.NumberFormat(locale === 'ar' ? 'ar-DZ' : locale, { maximumFractionDigits: i ? 1 : 0 }).format(v);
  return `${number} ${UNITS[locale][i]}`;
}
