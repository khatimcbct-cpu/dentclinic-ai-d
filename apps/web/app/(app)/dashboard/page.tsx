'use client';
import type { BranchDto, DashboardSummary } from '@dentclinic/shared';
import type { MessageKey } from '@dentclinic/translations';
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn, Input, Label, NativeSelect, Skeleton } from '@dentclinic/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Activity, AlarmClock, Banknote, HandCoins, Receipt, Stethoscope, Wallet, Bot, Building2, CalendarCheck, CalendarDays, CheckCircle2, Circle, Clock, Hand, KeyRound, ListTodo, Megaphone, MessageCircle, PhoneIncoming, PhoneMissed, PhoneOutgoing, Send, TriangleAlert, UserX, Users, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { MODULE_ICONS, UPCOMING } from '@/components/nav';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber, presetRange, type RangePreset } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';
import { DailyBarChart } from './daily-bar-chart';
import { AppointmentStatusBadge } from '@/components/appointments/appointment-details-dialog';
import { usePractitionerName } from '@/lib/scheduling';
import { formatCents } from '@/lib/money';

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
  const drName = usePractitionerName();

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

      {s && (s.patients || s.appointments || s.messaging || s.ai || s.followUps || s.calls || s.marketing || s.finance || s.doctors) && (
        <>
          <div className={cn('mb-6 grid gap-4 empty:hidden sm:grid-cols-2 xl:grid-cols-4', summary.isFetching && 'opacity-80 transition-opacity')}>
            {s.patients && (
              <Kpi label={t('dashboard.patientsActive')} value={n(s.patients.active)} sub={t('dashboard.newPatients', { count: s.patients.newInRange })} icon={UsersRound} />
            )}
            {s.appointments && (
              <>
                <Kpi label={t('dashboard.appointmentsToday')} value={n(s.appointments.today)} sub={t('dashboard.todayRemaining', { count: s.appointments.todayRemaining })} icon={Clock} />
                <Kpi
                  label={t('dashboard.appointmentsPeriod')}
                  value={n(s.appointments.inRange)}
                  sub={t('dashboard.completedNoShow', { completed: s.appointments.completed, noShows: s.appointments.noShows })}
                  icon={CalendarDays}
                />
                <Kpi label={t('appointmentStatuses.CANCELLED')} value={n(s.appointments.cancelled)} icon={CalendarCheck} />
              </>
            )}
          </div>
          {s.appointments && (
            <div className="mb-6 grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>{t('dashboard.appointmentActivity')}</CardTitle>
                  <CardDescription>{t('dashboard.appointmentActivityHint')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <DailyBarChart
                    data={s.appointments.perDay}
                    series={['booked', 'completed'] as const}
                    labels={{ booked: t('dashboard.booked'), completed: t('dashboard.completed') }}
                    caption={t('dashboard.appointmentActivity')}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>{t('dashboard.agenda')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {s.appointments.agenda.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('dashboard.agendaEmpty')}</p>
                  ) : (
                    <ul className="grid gap-3">
                      {s.appointments.agenda.map((a) => (
                        <li key={a.id} className="flex items-start gap-3 text-sm">
                          <span className="w-12 shrink-0 tabular font-medium" dir="ltr">{a.startTime}</span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{a.patient.lastName} {a.patient.firstName}</p>
                            <p className="truncate text-xs text-muted-foreground">{drName(a.practitioner)}{a.type ? ` · ${a.type.name}` : ''}</p>
                          </div>
                          <AppointmentStatusBadge status={a.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button asChild variant="link" size="sm" className="mt-2 px-0">
                    <Link href="/appointments">{t('dashboard.openAgenda')}</Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
          {s.finance && (
            <section className="mb-6" aria-labelledby="dash-finance">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="dash-finance" className="text-sm font-semibold text-muted-foreground">{t('dashboard.financeTitle')}</h2>
                {can(user, 'reports.finance') && (
                  <Button asChild variant="link" size="sm" className="px-0">
                    <Link href="/reports">{t('dashboard.openReports')}</Link>
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label={t('dashboard.collectedToday')} value={formatCents(s.finance.collectedToday, locale)} icon={Banknote} />
                <Kpi label={t('dashboard.collectedMonth')} value={formatCents(s.finance.collectedMonth, locale)} icon={HandCoins} />
                <Kpi
                  label={t('dashboard.collectedPeriod')}
                  value={formatCents(s.finance.collected, locale)}
                  sub={t('dashboard.invoicedExpenses', { invoiced: formatCents(s.finance.invoiced, locale), expenses: formatCents(s.finance.expenses, locale) })}
                  icon={Wallet}
                />
                <Kpi
                  label={t('dashboard.outstanding')}
                  value={formatCents(s.finance.outstanding, locale)}
                  sub={t('dashboard.outstandingInvoices', { count: s.finance.outstandingInvoices })}
                  icon={Receipt}
                />
              </div>
            </section>
          )}
          {s.doctors && s.doctors.length > 0 && (
            <section className="mb-6" aria-labelledby="dash-doctors">
              <h2 id="dash-doctors" className="mb-3 text-sm font-semibold text-muted-foreground">{t('dashboard.doctorsTitle')}</h2>
              <Card>
                <ul className="divide-y">
                  {s.doctors.map((d) => (
                    <li key={d.practitionerId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <span className="flex items-center gap-2 font-medium"><Stethoscope className="size-4 text-muted-foreground" aria-hidden /> {d.name}</span>
                      <span className="flex flex-wrap gap-x-4 text-muted-foreground">
                        <span>{t('dashboard.doctorCompleted', { count: d.completed })}</span>
                        <span>{t('dashboard.doctorNoShows', { count: d.noShows })}</span>
                        {d.collected !== null && <span className="font-medium text-foreground tabular">{formatCents(d.collected, locale)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
          {s.messaging && (
            <section className="mb-6" aria-labelledby="dash-messaging">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="dash-messaging" className="text-sm font-semibold text-muted-foreground">{t('dashboard.messagingTitle')}</h2>
                <Button asChild variant="link" size="sm" className="px-0">
                  <Link href="/communications">{t('dashboard.openCommunications')}</Link>
                </Button>
              </div>
              {!s.messaging.enabled && s.messaging.sent + s.messaging.received + s.messaging.failed === 0 ? (
                <Alert variant="info">{t('dashboard.messagingDisabled')}</Alert>
              ) : (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Kpi
                    label={t('dashboard.messagesSent')}
                    value={n(s.messaging.sent)}
                    sub={t('dashboard.deliveredRead', { delivered: s.messaging.delivered, read: s.messaging.read })}
                    icon={Send}
                  />
                  <Kpi label={t('dashboard.messagesReceived')} value={n(s.messaging.received)} icon={MessageCircle} />
                  <Kpi label={t('dashboard.messagesFailed')} value={n(s.messaging.failed)} icon={TriangleAlert} />
                </div>
              )}
            </section>
          )}
          {s.ai && (
            <section className="mb-6" aria-labelledby="dash-ai">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="dash-ai" className="text-sm font-semibold text-muted-foreground">{t('dashboard.aiTitle')}</h2>
                <Button asChild variant="link" size="sm" className="px-0">
                  <Link href="/ai-receptionist">{t('dashboard.openAi')}</Link>
                </Button>
              </div>
              {!s.ai.enabled && s.ai.conversations === 0 ? (
                <Alert variant="info">{t('dashboard.aiDisabled')}</Alert>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Kpi label={t('dashboard.aiConversations')} value={n(s.ai.conversations)} icon={MessageCircle} />
                  <Kpi label={t('dashboard.aiReplies')} value={n(s.ai.replies)} icon={Bot} />
                  <Kpi label={t('dashboard.aiBooked')} value={n(s.ai.booked)} icon={CalendarCheck} />
                  <Kpi label={t('dashboard.aiHandedOff')} value={n(s.ai.handedOff)} icon={Hand} />
                </div>
              )}
            </section>
          )}
          {(s.followUps || s.calls) && (
            <section className="mb-6" aria-labelledby="dash-followups">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="dash-followups" className="text-sm font-semibold text-muted-foreground">{t('dashboard.followUpsTitle')}</h2>
                {s.followUps && (
                  <Button asChild variant="link" size="sm" className="px-0">
                    <Link href="/follow-ups">{t('dashboard.openFollowUps')}</Link>
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {s.followUps && (
                  <>
                    <Kpi label={t('dashboard.tasksOpen')} value={n(s.followUps.open)} sub={t('dashboard.tasksDueToday', { count: s.followUps.dueToday })} icon={ListTodo} />
                    <Kpi label={t('dashboard.tasksOverdue')} value={n(s.followUps.overdue)} icon={AlarmClock} />
                  </>
                )}
                {s.calls && (
                  <>
                    <Kpi label={t('dashboard.callsInbound')} value={n(s.calls.inbound)} sub={t('dashboard.callsOutbound', { count: s.calls.outbound })} icon={s.calls.inbound ? PhoneIncoming : PhoneOutgoing} />
                    <Kpi label={t('dashboard.callsMissed')} value={n(s.calls.missed)} sub={t('dashboard.callsAwaiting', { count: s.calls.awaitingCallback })} icon={PhoneMissed} />
                  </>
                )}
              </div>
            </section>
          )}
          {s.marketing && (
            <section className="mb-6" aria-labelledby="dash-marketing">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="dash-marketing" className="text-sm font-semibold text-muted-foreground">{t('dashboard.marketingTitle')}</h2>
                <Button asChild variant="link" size="sm" className="px-0">
                  <Link href="/campaigns">{t('dashboard.openCampaigns')}</Link>
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label={t('dashboard.campaignsLaunched')} value={n(s.marketing.campaigns)} icon={Megaphone} />
                <Kpi label={t('dashboard.campaignMessages')} value={n(s.marketing.sent)} sub={t('dashboard.deliveredRead', { delivered: s.marketing.delivered, read: s.marketing.read })} icon={Send} />
                <Kpi label={t('dashboard.optOuts')} value={n(s.marketing.optOuts)} icon={UserX} />
              </div>
            </section>
          )}
        </>
      )}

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
          <CardContent>
            {s ? (
              <DailyBarChart
                data={s.loginActivity}
                series={['success', 'failed'] as const}
                labels={{ success: t('dashboard.successful'), failed: t('dashboard.failed') }}
                caption={t('dashboard.loginActivity')}
              />
            ) : (
              <Skeleton className="h-64" />
            )}
          </CardContent>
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
              const Icon = MODULE_ICONS[`modules.${m.module}` as MessageKey] ?? UPCOMING.find((u) => u.label === `modules.${m.module}`)?.icon ?? Circle;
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
