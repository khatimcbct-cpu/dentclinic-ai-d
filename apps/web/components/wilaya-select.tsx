'use client';
import type { WilayaDto } from '@dentclinic/shared';
import { NativeSelect } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { forwardRef } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export function useWilayas() {
  return useQuery({ queryKey: ['wilayas'], queryFn: () => api<WilayaDto[]>('/reference/wilayas'), staleTime: Infinity });
}

export function useWilayaName() {
  const { locale } = useI18n();
  const { data } = useWilayas();
  return (code: number | null | undefined) => {
    const w = data?.find((x) => x.code === code);
    return w ? `${String(w.code).padStart(2, '0')} · ${locale === 'ar' ? w.nameAr : w.nameFr}` : '—';
  };
}

/** Wilaya picker; value is the wilaya code as a string ('' = none). */
export const WilayaSelect = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>((props, ref) => {
  const { t, locale } = useI18n();
  const { data } = useWilayas();
  return (
    <NativeSelect ref={ref} {...props}>
      <option value="">{t('fields.selectPlaceholder')}</option>
      {data?.map((w) => (
        <option key={w.code} value={w.code}>
          {String(w.code).padStart(2, '0')} · {locale === 'ar' ? w.nameAr : w.nameFr}
        </option>
      ))}
    </NativeSelect>
  );
});
WilayaSelect.displayName = 'WilayaSelect';
