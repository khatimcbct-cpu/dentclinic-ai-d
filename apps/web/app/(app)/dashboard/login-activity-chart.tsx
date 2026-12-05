'use client';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatIsoDay } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

interface Point {
  date: string;
  success: number;
  failed: number;
}

/**
 * Sign-ins per day, two series. Colours come from validated chart tokens
 * (--chart-1 / --chart-2); text uses text tokens. A screen-reader table mirrors the data.
 */
export function LoginActivityChart({ data }: { data: Point[] }) {
  const { t, dir } = useI18n();
  const rtl = dir === 'rtl';
  const labels = { success: t('dashboard.successful'), failed: t('dashboard.failed') };
  return (
    <>
      <div className="h-64 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              reversed={rtl}
              tickFormatter={(d: string) => formatIsoDay(d)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={16}
            />
            <YAxis
              orientation={rtl ? 'right' : 'left'}
              allowDecimals={false}
              width={32}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              labelFormatter={(d) => formatIsoDay(String(d), true)}
              formatter={(value, name) => [value, labels[name as keyof typeof labels]]}
              contentStyle={{
                background: 'var(--popover)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                color: 'var(--popover-foreground)',
                fontSize: 12,
              }}
            />
            <Legend
              verticalAlign="top"
              height={28}
              content={() => (
                // Custom legend: flex + gap follows the document direction (Recharts' default
                // legend hard-codes a right margin after the icon, which collides in RTL).
                <ul className="flex flex-wrap items-center gap-4 pb-2 text-xs text-foreground">
                  {(['success', 'failed'] as const).map((key, i) => (
                    <li key={key} className="flex items-center gap-1.5">
                      <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: `var(--chart-${i + 1})` }} />
                      {labels[key]}
                    </li>
                  ))}
                </ul>
              )}
            />
            <Bar dataKey="success" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
            <Bar dataKey="failed" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={24} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{t('dashboard.loginActivity')}</caption>
        <thead>
          <tr>
            <th>{t('fields.date')}</th>
            <th>{labels.success}</th>
            <th>{labels.failed}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.date}>
              <td>{formatIsoDay(p.date, true)}</td>
              <td>{p.success}</td>
              <td>{p.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
