import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useI18n } from '../../i18n/I18nContext';
import { fmtNumber } from '../../lib/format';

export interface Series {
  key: string;
  name: string;
  color: string;
}

const axis = { fontSize: 11, fill: '#64748b' };
const tooltipStyle = { borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12, boxShadow: '0 8px 24px rgba(15,23,42,.08)' };

type Fmt = (v: number) => string;
const defaultFmt: Fmt = (v) => fmtNumber(v);

export function TrendArea({ data, xKey, series, height = 260, format = defaultFmt }: { data: object[]; xKey: string; series: Series[]; height?: number; format?: Fmt }) {
  const { dir } = useI18n();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
        <XAxis dataKey={xKey} tick={axis} axisLine={false} tickLine={false} reversed={dir === 'rtl'} />
        <YAxis tick={axis} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => format(Number(v))} orientation={dir === 'rtl' ? 'right' : 'left'} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => format(Number(v))} />
        {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, xKey, series, height = 260, stacked, horizontal, format = defaultFmt }: { data: object[]; xKey: string; series: Series[]; height?: number; stacked?: boolean; horizontal?: boolean; format?: Fmt }) {
  const { dir } = useI18n();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={!!horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" tick={axis} axisLine={false} tickLine={false} tickFormatter={(v) => format(Number(v))} reversed={dir === 'rtl'} />
            <YAxis type="category" dataKey={xKey} tick={axis} axisLine={false} tickLine={false} width={120} orientation={dir === 'rtl' ? 'right' : 'left'} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={axis} axisLine={false} tickLine={false} reversed={dir === 'rtl'} />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => format(Number(v))} orientation={dir === 'rtl' ? 'right' : 'left'} />
          </>
        )}
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => format(Number(v))} cursor={{ fill: 'rgba(22,68,46,0.05)' }} />
        {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} stackId={stacked ? 'a' : undefined} radius={stacked && i < series.length - 1 ? 0 : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={38} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Lines({ data, xKey, series, height = 260, format = defaultFmt }: { data: object[]; xKey: string; series: Series[]; height?: number; format?: Fmt }) {
  const { dir } = useI18n();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
        <XAxis dataKey={xKey} tick={axis} axisLine={false} tickLine={false} reversed={dir === 'rtl'} />
        <YAxis tick={axis} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => format(Number(v))} orientation={dir === 'rtl' ? 'right' : 'left'} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => format(Number(v))} />
        {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, height = 240, centerLabel, centerValue, format = defaultFmt, legend = true }: { data: { name: string; value: number; color: string }[]; height?: number; centerLabel?: string; centerValue?: string; format?: Fmt; legend?: boolean }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className={legend ? 'grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}>
      <div className="relative" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none">
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => format(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
        {(centerLabel || centerValue) && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold text-slate-900">{centerValue}</span>
            <span className="text-[11px] text-slate-500">{centerLabel}</span>
          </div>
        )}
      </div>
      {legend && (
        <ul className="space-y-1.5">
          {data.map((d) => (
            <li key={d.name} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
                <span className="truncate text-slate-600">{d.name}</span>
              </span>
              <span className="font-semibold text-slate-800 tabular-nums">{total ? Math.round((d.value / total) * 100) : 0}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
