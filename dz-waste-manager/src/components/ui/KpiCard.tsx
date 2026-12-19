import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';

const accents = {
  forest: 'bg-forest-50 text-forest-700',
  blue: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  violet: 'bg-violet-50 text-violet-700',
  red: 'bg-red-50 text-red-700',
  teal: 'bg-teal-50 text-teal-700',
  slate: 'bg-slate-100 text-slate-700',
};

export interface KpiCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  hint?: string;
  trend?: number; // %
  trendInverted?: boolean;
  accent?: keyof typeof accents;
  to?: string;
}

export function KpiCard({ label, value, icon: Icon, hint, trend, trendInverted, accent = 'forest', to }: KpiCardProps) {
  const positive = trend !== undefined && (trendInverted ? trend < 0 : trend >= 0);
  const body = (
    <div className="card group h-full p-4 transition hover:border-forest-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg ${accents[accent]}`}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
      <div className="mt-1.5 flex items-center gap-2 text-[11px]">
        {trend !== undefined && (
          <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${positive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
            {trend >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {trend >= 0 ? '+' : ''}
            {trend.toFixed(1)}%
          </span>
        )}
        {hint && <span className="truncate text-slate-500">{hint}</span>}
      </div>
    </div>
  );
  return to ? (
    <Link to={to} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}
