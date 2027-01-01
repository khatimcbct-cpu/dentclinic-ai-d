'use client';
import { REPORT_MAX_DAYS, type ReportDataset, type ReportGranularity } from '@dentclinic/shared';
import { Alert, Button, cn, EmptyState, Input, NativeSelect, Skeleton } from '@dentclinic/ui';
import { BarChart3, Download, Printer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { ActivitySection, AiSection, DoctorsSection, FinanceSection, MarketingSection, TelephonySection } from '@/components/reports/sections';
import { rangeDays, rangeValid, reportPreset, useCanExport, useReport, type ReportFilters, type ReportPreset } from '@/components/reports/use-report';
import { toQueryString } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useBranches } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

const PRESETS: ReportPreset[] = ['thisMonth', 'lastMonth', 'last30', 'last90', 'thisYear', 'last12'];
type Tab = 'activity' | 'doctors' | 'finance' | 'marketing' | 'telephony' | 'ai';

function ExportButton({ dataset, filters }: { dataset: ReportDataset; filters: ReportFilters }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadFile('/reports/export', { dataset, from: filters.from, to: filters.to, branchId: filters.branchId || undefined, granularity: filters.granularity, locale });
        } catch (e) {
          toast.error(errorMessage(i18n, e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download /> {t(`reports.datasets.${dataset}`)}
    </Button>
  );
}

function ReportsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const branches = useBranches();
  const canExport = useCanExport();
  const [preset, setPreset] = useState<ReportPreset | 'custom'>('thisMonth');
  const [filters, setFilters] = useState<ReportFilters>({ ...reportPreset('thisMonth'), branchId: '' });
  const [tab, setTab] = useState<Tab | null>(null);
  const report = useReport(filters);
  const valid = rangeValid(filters);
  const set = (patch: Partial<ReportFilters>) => {
    setPreset('custom');
    setFilters((f) => ({ ...f, ...patch }));
  };

  const d = report.data;
  const tabs = (
    [
      ['activity', d?.activity, 'reports.tabActivity'],
      ['doctors', d?.doctors, 'reports.tabDoctors'],
      ['finance', d?.finance, 'reports.tabFinance'],
      ['marketing', d?.marketing, 'reports.tabMarketing'],
      ['telephony', d?.telephony, 'reports.tabTelephony'],
      ['ai', d?.ai, 'reports.tabAi'],
    ] as const
  ).filter(([, section]) => section);
  const current = tab && tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0];
  const exportButton = (dataset: ReportDataset) => (canExport(dataset) ? <ExportButton key={dataset} dataset={dataset} filters={filters} /> : null);
  const printQuery = toQueryString({ from: filters.from, to: filters.to, branchId: filters.branchId || undefined, granularity: filters.granularity });

  return (
    <>
      <PageHeader
        title={t('reports.title')}
        description={t('reports.subtitle')}
        actions={
          valid && (
            <Button variant="outline" asChild>
              <Link href={`/print/reports${printQuery}`} target="_blank" rel="noopener"><Printer /> {t('finance.printPdf')}</Link>
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('reports.period')}>
          {PRESETS.map((p) => (
            <Button
              key={p}
              size="sm"
              variant={preset === p ? 'default' : 'outline'}
              aria-pressed={preset === p}
              onClick={() => {
                setPreset(p);
                setFilters((f) => ({ ...f, ...reportPreset(p) }));
              }}
            >
              {t(`reports.presets.${p}`)}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.from')}
            <Input type="date" dir="ltr" className="w-auto" value={filters.from} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.to')}
            <Input type="date" dir="ltr" className="w-auto" value={filters.to} onChange={(e) => set({ to: e.target.value })} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('reports.granularity')}
            <NativeSelect className="w-auto" value={filters.granularity} onChange={(e) => set({ granularity: e.target.value as ReportGranularity })}>
              <option value="day">{t('reports.byDay')}</option>
              <option value="month">{t('reports.byMonth')}</option>
            </NativeSelect>
          </label>
          {(branches.data?.length ?? 0) > 1 && (
            <label className="grid gap-1 text-xs text-muted-foreground">
              {t('fields.branch')}
              <NativeSelect className="w-auto" value={filters.branchId} onChange={(e) => setFilters((f) => ({ ...f, branchId: e.target.value }))}>
                <option value="">{t('finance.allBranches')}</option>
                {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </NativeSelect>
            </label>
          )}
        </div>
        {!valid && <p className="text-sm text-destructive">{filters.from > filters.to ? t('errors.invalidDateRange') : t('errors.reportRangeTooLong', { days: REPORT_MAX_DAYS })}</p>}
        {valid && filters.branchId && <p className="text-xs text-muted-foreground">{t('reports.branchScopeHint')}</p>}
        {valid && filters.granularity === 'day' && rangeDays(filters.from, filters.to) > 92 && <p className="text-xs text-muted-foreground">{t('reports.monthlyHint')}</p>}
      </div>

      {report.error && <Alert variant="error" className="mb-4">{errorMessage(i18n, report.error)}</Alert>}
      {valid && !d && !report.error && <Skeleton className="h-96" />}
      {d && tabs.length === 0 && <EmptyState icon={BarChart3} title={t('errors.forbidden')} />}
      {d && tabs.length > 0 && (
        <>
          <div role="tablist" aria-label={t('reports.title')} className="mb-4 inline-flex flex-wrap rounded-lg border bg-muted p-1">
            {tabs.map(([key, , label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={current === key}
                onClick={() => setTab(key)}
                className={cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors', current === key ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <div role="tabpanel">
            {current === 'activity' && d.activity && <ActivitySection data={d.activity} exportButton={exportButton} />}
            {current === 'doctors' && d.doctors && <DoctorsSection rows={d.doctors} exportButton={exportButton} />}
            {current === 'finance' && d.finance && <FinanceSection data={d.finance} exportButton={exportButton} />}
            {current === 'marketing' && d.marketing && <MarketingSection data={d.marketing} exportButton={exportButton} />}
            {current === 'telephony' && d.telephony && <TelephonySection data={d.telephony} exportButton={exportButton} />}
            {current === 'ai' && d.ai && <AiSection data={d.ai} exportButton={exportButton} />}
          </div>
          {!can(me, 'reports.export') && <p className="mt-4 text-xs text-muted-foreground">{t('reports.exportNeedsPermission')}</p>}
        </>
      )}
    </>
  );
}

export default function Page() {
  const me = useCurrentUser();
  const { t } = useI18n();
  if (!can(me, 'reports.activity') && !can(me, 'reports.finance') && !can(me, 'marketing.view')) return <EmptyState icon={BarChart3} title={t('errors.forbidden')} />;
  return <ReportsPage />;
}
