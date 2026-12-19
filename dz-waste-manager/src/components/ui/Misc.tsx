import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, FlaskConical, Inbox, Search, type LucideIcon } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { initials } from '../../lib/format';

export function PageHeader({ title, subtitle, actions, breadcrumbs, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; breadcrumbs?: { label: string; to?: string }[]; icon?: LucideIcon }) {
  return (
    <div className="mb-5">
      {breadcrumbs && (
        <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {breadcrumbs.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3 rtl:rotate-180" />}
              {b.to ? (
                <Link to={b.to} className="hover:text-forest-700 hover:underline">
                  {b.label}
                </Link>
              ) : (
                <span className="text-slate-700">{b.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-forest-600 to-forest-800 text-white shadow-sm sm:inline-flex">
              <Icon className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, text, action, icon: Icon = Inbox }: { title: string; text?: string; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon className="size-6" />
      </span>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-xs text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { L } = useI18n();
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? L('Rechercher…', 'بحث…')} className="input ps-9" />
    </div>
  );
}

export function FilterSelect({ value, onChange, options, allLabel }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; allLabel: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`input w-auto min-w-[9rem] pe-8 ${value ? 'border-forest-400 bg-forest-50/60 text-forest-900' : ''}`}>
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>;
}

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string; icon?: LucideIcon; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="scroll-thin mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition ${value === t.key ? 'border-forest-600 text-forest-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          {t.icon && <t.icon className="size-4" />}
          {t.label}
          {t.count !== undefined && <span className={`rounded-full px-1.5 text-[10px] font-bold ${value === t.key ? 'bg-forest-100 text-forest-800' : 'bg-slate-100 text-slate-500'}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function DetailItem({ label, children, icon: Icon }: { label: string; children: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-slate-500 uppercase">
        {Icon && <Icon className="size-3.5" />}
        {label}
      </dt>
      <dd className="mt-1 text-sm font-medium break-words text-slate-900">{children}</dd>
    </div>
  );
}

export function DetailGrid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return <dl className={`grid grid-cols-1 gap-x-6 gap-y-4 ${cols === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>{children}</dl>;
}

export function ProgressBar({ value, tone, showLabel }: { value: number; tone?: 'auto' | 'forest' | 'blue'; showLabel?: boolean }) {
  const v = Math.max(0, Math.min(100, value));
  const color = tone === 'blue' ? 'bg-sky-500' : tone === 'forest' ? 'bg-forest-600' : v >= 85 ? 'bg-red-500' : v >= 60 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${v}%` }} />
      </div>
      {showLabel && <span className="w-9 text-end text-xs font-semibold text-slate-600 tabular-nums">{Math.round(v)}%</span>}
    </div>
  );
}

export function Avatar({ name, size = 'md', color }: { name: string; size?: 'sm' | 'md' | 'lg'; color?: string }) {
  const s = size === 'sm' ? 'size-7 text-[10px]' : size === 'lg' ? 'size-16 text-lg' : 'size-9 text-xs';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${s}`} style={{ background: color ?? 'linear-gradient(135deg, var(--color-forest-500), var(--color-forest-800))' }}>
      {initials(name)}
    </span>
  );
}

export function Timeline({ items }: { items: { date: string; label: string; note?: string; by?: string }[] }) {
  return (
    <ol className="relative ms-2 border-s border-slate-200">
      {items.map((h, i) => (
        <li key={i} className="mb-4 ms-4 last:mb-0">
          <span className={`absolute -start-[5px] mt-1.5 size-2.5 rounded-full ring-4 ring-white ${i === items.length - 1 ? 'bg-forest-600' : 'bg-slate-300'}`} />
          <p className="text-sm font-medium text-slate-800">{h.label}</p>
          {h.note && <p className="text-xs text-slate-600">{h.note}</p>}
          <p className="text-[11px] text-slate-400">
            {new Date(h.date).toLocaleString(document.documentElement.lang === 'ar' ? 'ar-DZ' : 'fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
            {h.by ? ` · ${h.by}` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function DemoTag({ className = '' }: { className?: string }) {
  const { L } = useI18n();
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200 ${className}`}>
      <FlaskConical className="size-3" />
      {L('Données fictives', 'بيانات وهمية')}
    </span>
  );
}

export function StatPill({ label, value, tone = 'slate' }: { label: string; value: ReactNode; tone?: 'slate' | 'forest' | 'amber' | 'red' | 'blue' }) {
  const t = { slate: 'bg-slate-50 text-slate-700', forest: 'bg-forest-50 text-forest-800', amber: 'bg-amber-50 text-amber-800', red: 'bg-red-50 text-red-700', blue: 'bg-sky-50 text-sky-800' }[tone];
  return (
    <div className={`rounded-lg px-3 py-2 ${t}`}>
      <p className="text-[11px] font-medium opacity-75">{label}</p>
      <p className="text-base font-bold tabular-nums">{value}</p>
    </div>
  );
}
