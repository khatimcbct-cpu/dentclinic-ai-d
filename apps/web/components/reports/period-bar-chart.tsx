'use client';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatIsoDay } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

type Point<K extends string> = { period: string } & Record<K, number>;

/** "2027-01-15" → "15/01", "2027-01" → "01/2027". */
export function formatPeriod(period: string, withYear = false): string {
  if (period.length === 7) return `${period.slice(5, 7)}/${period.slice(0, 4)}`;
  return formatIsoDay(period, withYear);
}

/**
 * Bars per period, one or two series. Colours come from the validated chart tokens
 * (--chart-1 / --chart-2, fixed order); a legend is shown for two series, the card title names a single one.
 * A screen-reader table mirrors the data.
 */
export function PeriodBarChart<K extends string>({
  data,
  series,
  labels,
  caption,
  format = (v) => String(v),
  compact = (v) => String(v),
}: {
  data: Point<K>[];
  series: readonly [K] | readonly [K, K];
  labels: Record<K, string>;
  caption: string;
  /** Full value (tooltip, table). */
  format?: (v: number) => string;
  /** Axis tick. */
  compact?: (v: number) => string;
}) {
  const { t, dir } = useI18n();
  const rtl = dir === 'rtl';
  return (
    <>
      <div className="h-64 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="period"
              reversed={rtl}
              tickFormatter={(p: string) => formatPeriod(p)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={16}
            />
            <YAxis
              orientation={rtl ? 'right' : 'left'}
              allowDecimals={false}
              width={56}
              tickFormatter={(v: number) => compact(v)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              labelFormatter={(p) => formatPeriod(String(p), true)}
              formatter={(value, name) => [format(Number(value)), labels[name as K]]}
              contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--popover-foreground)', fontSize: 12 }}
            />
            {series.length > 1 && (
              <Legend
                verticalAlign="top"
                height={28}
                content={() => (
                  <ul className="flex flex-wrap items-center gap-4 pb-2 text-xs text-foreground">
                    {series.map((key, i) => (
                      <li key={key} className="flex items-center gap-1.5">
                        <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: `var(--chart-${i + 1})` }} />
                        {labels[key]}
                      </li>
                    ))}
                  </ul>
                )}
              />
            )}
            {series.map((key, i) => (
              <Bar key={key} dataKey={key} fill={`var(--chart-${i + 1})`} radius={[4, 4, 0, 0]} maxBarSize={24} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th>{t('reports.period')}</th>
            {series.map((key) => <th key={key}>{labels[key]}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.period}>
              <td>{formatPeriod(p.period, true)}</td>
              {series.map((key) => <td key={key}>{format(p[key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
