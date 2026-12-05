'use client';
import type { BranchDto, DashboardSummary } from '@dentclinic/shared';
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn, Input, Label, NativeSelect, Skeleton } from '@dentclinic/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Activity, Building2, CheckCircle2, Circle, KeyRound, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { UPCOMING } from '@/components/nav';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber, presetRange, type RangePreset } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';
import { LoginActivityChart } from './login-activity-chart';

const PRESETS: RangePreset[] = ['today', 'last7', 'last30', 'thisMonth'];

function Kpi({ label, value, sub, icon: Icon }: { label: string; value: string; sub?: string; icon: typeof Users }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 text-3xl font-semibold tabular tracking-tight">{value}</p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
          <Icon className="size-5" aria-hidden />
        </span>
      </CardContent>
    </Card>
  );
}

function Dashboard() {
  const i18n = useI18n();
  const { t, tDynamic, locale } = i18n;
  const user = useCurrentUser();
  const [preset, setPreset] = useState<RangePreset | 'custom'>('last7');
  const [range, setRange] = useState(() => presetRange('last7'));
  const [branchId, setBranchId] = useState('');

  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api<BranchDto[]>('/branches'),
    enabled: can(user, 'branches.view'),
  });
  const summary = useQuery({
    queryKey: ['dashboard', range, branchId],
    queryFn: () => api<DashboardSummary>('/dashboard/summary', { query: { ...range, branchId } }),
    placeholderData: keepPreviousData,
    enabled: range.from <= range.to,
  });
  const s = summary.data;
  const n = (v: number) => formatNumber(v, locale);

  function choose(p: RangePreset | 'custom') {
    setPreset(p);
    if (p !== 'custom') setRange(presetRange(p));
  }

  const checklistDone = s?.setupChecklist.every((c) => c.done);

  return (
    <>
      <PageHeader title={t('dashboard.welcome', { name: user.firstName })} description={t('dashboard.subtitle')} />

      {/* Filters: one row above the content. */}
      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t('dashboard.period')}</span>
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('dashboard.period')}>
              {[...PRESETS, 'custom' as const].map((p) => (
                <Button key={p} size="sm" variant={preset === p ? 'default' : 'outline'} aria-pressed={preset === p} onClick={() => choose(p)}>
                  {t(`dashboard.${p}`)}
                </Button>
              ))}
            </div>
          </div>
          {preset === 'custom' && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="from" className="text-xs text-muted-foreground">{t('dashboard.from')}</Label>
                <Input id="from" type="date" className="h-8 w-40" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="to" className="text-xs text-muted-foreground">{t('dashboard.to')}</Label>
                <Input id="to" type="date" className="h-8 w-40" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
              </div>
            </>
          )}
          {branches.data && branches.data.length > 1 && (
            <div className="grid gap-1.5 sm:ms-auto">
              <Label htmlFor="branch" className="text-xs text-muted-foreground">{t('dashboard.branch')}</Label>
              <NativeSelect id="branch" className="h-8 w-56" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">{t('dashboard.allBranches')}</option>
                {branches.data.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            </div>
          )}
        </CardContent>
      </Card>

      {summary.error && <Alert variant="error" className="mb-6">{errorMessage(i18n, summary.error)}</Alert>}

      <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-4', summary.isFetching && 'opacity-80 transition-opacity')}>
        {s ? (
          <>
            <Kpi label={t('dashboard.activeUsers')} value={n(s.system.activeUsers)} sub={t('dashboard.inactiveUsers', { count: s.system.inactiveUsers })} icon={Users} />
            <Kpi label={t('dashboard.branches')} value={n(s.system.branches)} icon={Building2} />
            <Kpi label={t('dashboard.activeSessions')} value={n(s.system.activeSessions)} icon={Activity} />
            <Kpi label={t('dashboard.logins')} value={n(s.system.logins)} sub={t('dashboard.failedLogins', { count: s.system.failedLogins })} icon={KeyRound} />
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px]" />)
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('dashboard.loginActivity')}</CardTitle>
            <CardDescription>{t('dashboard.loginActivityHint')}</CardDescription>
          </CardHeader>
          <CardContent>{s ? <LoginActivityChart data={s.loginActivity} /> : <Skeleton className="h-64" />}</CardContent>
        </Card>

        <div className="grid content-start gap-6">
          {s && !checklistDone && can(user, 'settings.update') && (
            <Card className="border-accent/50">
              <CardHeader className="pb-3">
                <CardTitle>{t('dashboard.setupChecklist')}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2.5">
                  {s.setupChecklist.map((c) => (
                    <li key={c.key} className="flex items-center gap-2 text-sm">
                      {c.done ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <Circle className="size-4 text-muted-foreground" aria-hidden />}
                      {c.done ? (
                        <span className="text-muted-foreground line-through">{tDynamic(`dashboard.checklist.${c.key}`)}</span>
                      ) : (
                        <Link
                          className="font-medium text-primary underline-offset-4 hover:underline"
                          href={c.key === 'teamMembers' && can(user, 'users.view') ? '/users' : '/settings'}
                        >
                          {tDynamic(`dashboard.checklist.${c.key}`)}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {s?.recentActivity && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>{t('dashboard.recentActivity')}</CardTitle>
              </CardHeader>
              <CardContent>
                {s.recentActivity.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('dashboard.noActivity')}</p>
                ) : (
                  <ul className="grid gap-3">
                    {s.recentActivity.map((a) => (
                      <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{tDynamic(`audit.actions.${a.action}`)}</p>
                          <p className="truncate text-xs text-muted-foreground">{a.actorName ?? t('audit.system')}</p>
                        </div>
                        <time className="shrink-0 text-xs text-muted-foreground tabular" dateTime={a.createdAt}>
                          {formatDateTime(a.createdAt)}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
                {can(user, 'audit.view') && (
                  <Button asChild variant="link" size="sm" className="mt-2 px-0">
                    <Link href="/audit">{t('nav.audit')}</Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{t('dashboard.modulesTitle')}</CardTitle>
          <CardDescription>{t('dashboard.modulesHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {s?.modules.map((m) => {
              const Icon = UPCOMING.find((u) => u.label === `modules.${m.module}`)?.icon ?? Circle;
              return (
                <li key={m.module} className={cn('flex items-center gap-3 rounded-md border p-3', !m.available && 'border-dashed')}>
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{tDynamic(`modules.${m.module}`)}</span>
                  <Badge variant={m.available ? 'success' : 'outline'}>
                    {m.available ? t('common.active') : t('common.phase', { phase: m.phase })}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

export default function DashboardPage() {
  return (
    <RequirePermission permission="dashboard.view">
      <Dashboard />
    </RequirePermission>
  );
}
