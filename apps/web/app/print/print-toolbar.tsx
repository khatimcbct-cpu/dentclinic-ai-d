'use client';
import { Button } from '@dentclinic/ui';
import { Printer, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

/** Screen-only toolbar; the browser's print dialog offers "Save as PDF". */
export function PrintToolbar({ ready }: { ready: boolean }) {
  const { t } = useI18n();
  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-neutral-50 px-4 py-2 text-sm text-neutral-600">
      <span>{t('print.hint')}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => window.close()}><X /> {t('common.close')}</Button>
        <Button size="sm" disabled={!ready} onClick={() => window.print()}><Printer /> {t('print.print')}</Button>
      </div>
    </div>
  );
}
