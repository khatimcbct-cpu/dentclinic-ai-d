'use client';
import { cn } from '@dentclinic/ui';
import { AlertTriangle, Info, Wrench } from 'lucide-react';
import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLicenseSummary } from '@/lib/license';
import { can, useSession } from '@/lib/session';

const TRIAL_WARNING_DAYS = 10;

/** Trial, offline, read-only and maintenance notice under the top bar. */
export function LicenseBanner() {
  const { t, tDynamic } = useI18n();
  const { data: s } = useLicenseSummary();
  const { data: user } = useSession();
  if (!s) return null;

  let tone: 'info' | 'warning' | 'error' = 'info';
  let text: string | null = null;
  let Icon = Info;
  if (s.maintenance) {
    text = t('licenseBanner.maintenance');
    Icon = Wrench;
  } else if (s.mode === 'READ_ONLY') {
    tone = 'error';
    Icon = AlertTriangle;
    text = t('licenseBanner.readOnly', { reason: tDynamic(`licenseReasons.${s.reason ?? 'expired'}`) });
  } else if (s.mode === 'GRACE' && s.tokenExpiresAt) {
    tone = 'warning';
    Icon = AlertTriangle;
    text = t('licenseBanner.grace', { date: formatDate(s.tokenExpiresAt) });
  } else if (s.mode === 'TRIAL' && s.trialEndsAt) {
    const days = Math.max(0, Math.ceil((new Date(s.trialEndsAt).getTime() - Date.now()) / 86_400_000));
    if (days <= TRIAL_WARNING_DAYS) tone = 'warning';
    text = t('licenseBanner.trial', { days });
  }
  if (!text) return null;

  return (
    <div
      role={tone === 'info' ? 'status' : 'alert'}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm sm:px-6 lg:px-8',
        tone === 'info' && 'border-primary/20 bg-primary/5 text-foreground',
        tone === 'warning' && 'border-warning/30 bg-warning/10 text-foreground [&>svg]:text-warning',
        tone === 'error' && 'border-destructive/30 bg-destructive/10 text-destructive',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">{text}</span>
      {!s.maintenance && can(user, 'system.license') && (
        <Link href="/settings/license" className="font-medium underline underline-offset-4">
          {t('licenseBanner.manage')}
        </Link>
      )}
    </div>
  );
}
