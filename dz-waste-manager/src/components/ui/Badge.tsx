import type { ReactNode } from 'react';
import type { LabelDef, Tone } from '../../data/constants';
import { useI18n } from '../../i18n/I18nContext';

const tones: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  gray: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  orange: 'bg-orange-50 text-orange-700 ring-orange-600/20',
};
const dots: Record<Tone, string> = {
  green: 'bg-emerald-500',
  blue: 'bg-sky-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  gray: 'bg-slate-400',
  violet: 'bg-violet-500',
  teal: 'bg-teal-500',
  orange: 'bg-orange-500',
};

export function Badge({ tone = 'gray', children, dot, className = '' }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset ${tones[tone]} ${className}`}>
      {dot && <span className={`size-1.5 rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}

/** Badge driven by a bilingual label definition (statuses, priorities…) */
export function StatusBadge<K extends string>({ map, value, dot = true }: { map: Record<K, LabelDef>; value: K; dot?: boolean }) {
  const { tl } = useI18n();
  const def = map[value];
  if (!def) return null;
  return (
    <Badge tone={def.tone ?? 'gray'} dot={dot}>
      {tl(def)}
    </Badge>
  );
}
