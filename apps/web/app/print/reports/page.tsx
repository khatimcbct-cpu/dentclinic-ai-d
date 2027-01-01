'use client';
import type { ReportGranularity } from '@dentclinic/shared';
import { Alert, Skeleton } from '@dentclinic/ui';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ActivitySection, AiSection, DoctorsSection, FinanceSection, MarketingSection, TelephonySection } from '@/components/reports/sections';
import { useReport } from '@/components/reports/use-report';
import { formatDateTime, formatIsoDay } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useBranches } from '@/lib/scheduling';
import { useSession } from '@/lib/session';
import { PrintToolbar } from '../print-toolbar';

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-8 border-b pb-1 text-lg font-semibold first:mt-0">{children}</h2>;
}

function ReportPrint() {
  const i18n = useI18n();
  const { t } = i18n;
  const params = useSearchParams();
  const session = useSession();
  const filters = {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    branchId: params.get('branchId') ?? '',
    granularity: (params.get('granularity') === 'month' ? 'month' : 'day') as ReportGranularity,
  };
  const report = useReport(filters);
  const branches = useBranches();
  const branchName = filters.branchId ? branches.data?.find((b) => b.id === filters.branchId)?.name : t('finance.allBranches');

  useEffect(() => {
    document.title = `${t('reports.title')} ${filters.from} – ${filters.to}`;
  }, [t, filters.from, filters.to]);

  if (report.error) return <div className="p-6"><Alert variant="error">{errorMessage(i18n, report.error)}</Alert></div>;
  const d = report.data;
  return (
    <>
      <PrintToolbar ready={Boolean(d)} />
      <main className="mx-auto max-w-[277mm] p-8 print:p-0">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold">{t('reports.title')}</h1>
          <p className="text-sm text-neutral-600">
            {t('reports.printRange', { from: filters.from ? formatIsoDay(filters.from, true) : '', to: filters.to ? formatIsoDay(filters.to, true) : '' })}
            {branchName ? ` · ${branchName}` : ''} · {t('reports.printedBy', { name: session.data ? `${session.data.firstName} ${session.data.lastName}` : '', at: formatDateTime(new Date()) })}
          </p>
        </header>
        {!d ? (
          <Skeleton className="h-96" />
        ) : (
          <div className="grid gap-0">
            {d.activity && (<><H2>{t('reports.tabActivity')}</H2><ActivitySection data={d.activity} /></>)}
            {d.doctors && (<><H2>{t('reports.tabDoctors')}</H2><DoctorsSection rows={d.doctors} /></>)}
            {d.finance && (<><H2>{t('reports.tabFinance')}</H2><FinanceSection data={d.finance} /></>)}
            {d.marketing && (<><H2>{t('reports.tabMarketing')}</H2><MarketingSection data={d.marketing} /></>)}
            {d.telephony && (<><H2>{t('reports.tabTelephony')}</H2><TelephonySection data={d.telephony} /></>)}
            {d.ai && (<><H2>{t('reports.tabAi')}</H2><AiSection data={d.ai} /></>)}
          </div>
        )}
      </main>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-96" />}>
      <ReportPrint />
    </Suspense>
  );
}
