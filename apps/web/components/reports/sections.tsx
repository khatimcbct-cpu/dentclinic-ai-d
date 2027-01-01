'use client';
import { AGING_BUCKETS, type ReportDataset, type ReportDto } from '@dentclinic/shared';
import { Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@dentclinic/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { PeriodBarChart } from './period-bar-chart';

type Section<K extends keyof ReportDto> = NonNullable<ReportDto[K]>;

function useFormatters() {
  const { locale } = useI18n();
  return {
    money: (c: number) => formatCents(c, locale),
    /** Axis ticks in thousands of dinars. */
    moneyCompact: (c: number) => (Math.abs(c) >= 100_000 ? `${formatNumber(Math.round(c / 10_000) / 10, locale)}k` : formatNumber(Math.round(c / 100), locale)),
    num: (n: number) => formatNumber(n, locale),
    rate: (r: number | null) => (r === null ? '—' : `${formatNumber(Math.round(r * 1000) / 10, locale)} %`),
  };
}

export function Kpis({ items }: { items: [label: string, value: string, tone?: 'destructive' | 'success'][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 print-avoid-break">
      {items.map(([label, value, tone]) => (
        <div key={label} className="rounded-lg border bg-card p-3">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className={`text-xl font-semibold tabular ${tone === 'destructive' ? 'text-destructive' : tone === 'success' ? 'text-success' : ''}`}>{value}</div>
        </div>
      ))}
    </div>
  );
}

function Block({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="print-avoid-break">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
      </CardHeader>
      {children}
    </Card>
  );
}

export type ExportButton = (dataset: ReportDataset) => React.ReactNode;

export function ActivitySection({ data, exportButton }: { data: Section<'activity'>; exportButton?: ExportButton }) {
  const { t, tDynamic } = useI18n();
  const f = useFormatters();
  const a = data.appointments;
  const p = data.patients;
  return (
    <div className="grid gap-4">
      <Kpis
        items={[
          [t('reports.booked'), f.num(a.booked)],
          [t('reports.completed'), f.num(a.completed), 'success'],
          [t('reports.cancelled'), f.num(a.cancelled)],
          [t('reports.noShows'), f.num(a.noShow), a.noShow ? 'destructive' : undefined],
          [t('reports.noShowRate'), f.rate(a.noShowRate)],
        ]}
      />
      <Block title={t('reports.appointmentsTitle')} actions={exportButton?.('appointments')}>
        <CardContent>
          <PeriodBarChart
            data={a.series}
            series={['completed', 'noShow'] as const}
            labels={{ completed: t('reports.completed'), noShow: t('reports.noShows') }}
            caption={t('reports.appointmentsTitle')}
            format={f.num}
            compact={f.num}
          />
          {a.bySource.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span className="text-muted-foreground">{t('reports.bySource')} :</span>
              {a.bySource.map((s) => (
                <span key={s.source}>{tDynamic(`appointmentSources.${s.source}`)} <span className="font-medium tabular">{f.num(s.count)}</span></span>
              ))}
            </div>
          )}
        </CardContent>
      </Block>
      <Kpis
        items={[
          [t('reports.newPatients'), f.num(p.newPatients)],
          [t('reports.seenPatients'), f.num(p.seen)],
          [t('reports.firstVisits'), f.num(p.firstVisits)],
          [t('reports.returningPatients'), f.num(p.returning)],
        ]}
      />
      <Block title={t('reports.newPatientsTitle')} actions={exportButton?.('patients')}>
        <CardContent>
          <PeriodBarChart data={p.series} series={['newPatients'] as const} labels={{ newPatients: t('reports.newPatients') }} caption={t('reports.newPatientsTitle')} format={f.num} compact={f.num} />
        </CardContent>
      </Block>
    </div>
  );
}

export function DoctorsSection({ rows, exportButton }: { rows: Section<'doctors'>; exportButton?: ExportButton }) {
  const { t } = useI18n();
  const f = useFormatters();
  const money = rows.some((r) => r.invoiced !== null);
  return (
    <Block title={t('reports.doctorsTitle')} actions={exportButton?.('doctors')}>
      {rows.length === 0 ? (
        <CardContent className="text-sm text-muted-foreground">{t('reports.noData')}</CardContent>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t('finance.practitioner')}</TableHead>
              <TableHead className="text-end">{t('reports.appointments')}</TableHead>
              <TableHead className="text-end">{t('reports.completed')}</TableHead>
              <TableHead className="text-end">{t('reports.noShowRate')}</TableHead>
              <TableHead className="text-end">{t('reports.patients')}</TableHead>
              {money && <TableHead className="text-end">{t('finance.invoiced')}</TableHead>}
              {money && <TableHead className="text-end">{t('finance.collected')}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.practitionerId}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-end tabular">{f.num(r.appointments)}</TableCell>
                <TableCell className="text-end tabular">{f.num(r.completed)}</TableCell>
                <TableCell className="text-end tabular">{f.rate(r.noShowRate)}</TableCell>
                <TableCell className="text-end tabular">{f.num(r.patients)}</TableCell>
                {money && <TableCell className="text-end tabular">{f.money(r.invoiced ?? 0)}</TableCell>}
                {money && <TableCell className="text-end tabular">{f.money(r.collected ?? 0)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Block>
  );
}

export function FinanceSection({ data, exportButton }: { data: Section<'finance'>; exportButton?: ExportButton }) {
  const { t } = useI18n();
  const f = useFormatters();
  return (
    <div className="grid gap-4">
      <Kpis
        items={[
          [t('finance.invoiced'), f.money(data.invoiced)],
          [t('finance.collected'), f.money(data.collected), 'success'],
          [t('reports.expenses'), f.money(data.expenses)],
          [t('reports.net'), f.money(data.net), data.net < 0 ? 'destructive' : undefined],
          [t('reports.discounts'), f.money(data.discounts)],
        ]}
      />
      <Block
        title={t('reports.cashflowTitle')}
        actions={
          <>
            {exportButton?.('revenue')}
            {exportButton?.('invoices')}
            {exportButton?.('payments')}
          </>
        }
      >
        <CardContent>
          <PeriodBarChart
            data={data.series}
            series={['collected', 'expenses'] as const}
            labels={{ collected: t('finance.collected'), expenses: t('reports.expenses') }}
            caption={t('reports.cashflowTitle')}
            format={f.money}
            compact={f.moneyCompact}
          />
        </CardContent>
      </Block>
      <div className="grid gap-4 lg:grid-cols-3">
        <Block title={t('reports.byMethod')}>
          <Table>
            <TableBody>
              {data.byMethod.filter((m) => m.count > 0).map((m) => (
                <TableRow key={m.method}>
                  <TableCell>{t(`paymentMethods.${m.method}`)} <span className="text-xs text-muted-foreground">({f.num(m.count)})</span></TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular">{f.money(m.amount)}</TableCell>
                </TableRow>
              ))}
              {data.byMethod.every((m) => m.count === 0) && <TableRow><TableCell className="text-muted-foreground">{t('reports.noData')}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Block>
        <Block title={t('reports.expensesByCategory')} actions={exportButton?.('expenses')}>
          <Table>
            <TableBody>
              {data.expensesByCategory.map((c) => (
                <TableRow key={c.category}>
                  <TableCell>{t(`expenseCategories.${c.category}`)} <span className="text-xs text-muted-foreground">({f.num(c.count)})</span></TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular">{f.money(c.amount)}</TableCell>
                </TableRow>
              ))}
              {data.expensesByCategory.length === 0 && <TableRow><TableCell className="text-muted-foreground">{t('reports.noData')}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Block>
        <Block title={t('reports.outstandingTitle')} actions={exportButton?.('outstanding')}>
          <CardContent className="grid gap-1.5 text-sm">
            <p className="text-muted-foreground">{t('reports.outstandingHint', { count: data.outstanding.invoices })}</p>
            {AGING_BUCKETS.map((b) => (
              <div key={b} className="flex justify-between">
                <span>{t(`agingBuckets.${b}`)}</span>
                <span className={`tabular ${b === 'd90_plus' && data.outstanding.aging[b] > 0 ? 'text-destructive' : ''}`}>{f.money(data.outstanding.aging[b])}</span>
              </div>
            ))}
            <div className="flex justify-between border-t pt-1.5 font-semibold"><span>{t('finance.total')}</span><span className="tabular">{f.money(data.outstanding.total)}</span></div>
          </CardContent>
        </Block>
      </div>
    </div>
  );
}

export function MarketingSection({ data, exportButton }: { data: Section<'marketing'>; exportButton?: ExportButton }) {
  const { t, tDynamic } = useI18n();
  const f = useFormatters();
  return (
    <div className="grid gap-4">
      <Kpis items={[[t('reports.campaigns'), f.num(data.campaigns.length)], [t('reports.newConsents'), f.num(data.newConsents)], [t('reports.optOuts'), f.num(data.optOuts)]]} />
      <Block title={t('reports.campaignsTitle')} actions={exportButton?.('marketing')}>
        {data.campaigns.length === 0 ? (
          <CardContent className="text-sm text-muted-foreground">{t('reports.noData')}</CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('reports.campaign')}</TableHead>
                <TableHead className="text-end">{t('reports.recipients')}</TableHead>
                <TableHead className="text-end">{t('reports.delivered')}</TableHead>
                <TableHead className="text-end">{t('reports.read')}</TableHead>
                <TableHead className="text-end">{t('reports.failed')}</TableHead>
                <TableHead className="text-end">{t('reports.bookedAfter')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">{tDynamic(`campaignStatuses.${c.status}`)}{c.startedAt ? ` · ${formatDate(c.startedAt)}` : ''}</div>
                  </TableCell>
                  <TableCell className="text-end tabular">{f.num(c.recipients)}</TableCell>
                  <TableCell className="text-end tabular">{f.num(c.delivered)}</TableCell>
                  <TableCell className="text-end tabular">{f.num(c.read)}</TableCell>
                  <TableCell className="text-end tabular">{f.num(c.failed)}</TableCell>
                  <TableCell className="text-end font-medium tabular">{f.num(c.booked)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <CardContent className="pt-3 text-xs text-muted-foreground">{t('reports.attributionHint')}</CardContent>
      </Block>
    </div>
  );
}

export function TelephonySection({ data, exportButton }: { data: Section<'telephony'>; exportButton?: ExportButton }) {
  const { t } = useI18n();
  const f = useFormatters();
  return (
    <div className="grid gap-4">
      <Kpis
        items={[
          [t('reports.inbound'), f.num(data.inbound)],
          [t('reports.outbound'), f.num(data.outbound)],
          [t('reports.missed'), f.num(data.missed), data.missed ? 'destructive' : undefined],
          [t('reports.missedRate'), f.rate(data.missedRate)],
          [t('reports.medianCallback'), data.medianCallbackMinutes === null ? '—' : t('reports.minutes', { n: f.num(Math.round(data.medianCallbackMinutes)) })],
        ]}
      />
      <Block title={t('reports.callsTitle')} actions={exportButton?.('telephony')}>
        <CardContent>
          <PeriodBarChart data={data.series} series={['inbound', 'missed'] as const} labels={{ inbound: t('reports.inbound'), missed: t('reports.missed') }} caption={t('reports.callsTitle')} format={f.num} compact={f.num} />
          <p className="mt-3 text-sm text-muted-foreground">{t('reports.callbacks', { done: data.callbacksDone, open: data.callbacksOpen })}</p>
        </CardContent>
      </Block>
    </div>
  );
}

export function AiSection({ data, exportButton }: { data: Section<'ai'>; exportButton?: ExportButton }) {
  const { t } = useI18n();
  const f = useFormatters();
  return (
    <Block title={t('reports.aiTitle')} actions={exportButton?.('ai')}>
      <CardContent className="grid gap-3">
        {!data.enabled && <p className="text-sm text-muted-foreground">{t('reports.aiDisabled')}</p>}
        <Kpis
          items={[
            [t('reports.aiConversations'), f.num(data.conversations)],
            [t('reports.aiHandoffRate'), f.rate(data.handoffRate)],
            [t('reports.aiBooked'), f.num(data.booked), 'success'],
            [t('reports.aiCancelled'), f.num(data.cancelled)],
            [t('reports.aiReplies'), f.num(data.replies)],
          ]}
        />
        <p className="text-xs text-muted-foreground">{t('reports.aiTokens', { prompt: f.num(data.promptTokens), completion: f.num(data.completionTokens) })}</p>
      </CardContent>
    </Block>
  );
}
