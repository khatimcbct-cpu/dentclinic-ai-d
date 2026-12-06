'use client';
import { DEFAULT_TIMEZONE, addDaysIso, eachIsoDate, localTime, minutesToTime, timeToMinutes, type AppointmentDto, type PractitionerDto } from '@dentclinic/shared';
import { Alert, Button, Card, Checkbox, cn, EmptyState, Input, NativeSelect, Skeleton } from '@dentclinic/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarX, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AppointmentDetailsDialog, AppointmentStatusBadge } from '@/components/appointments/appointment-details-dialog';
import { AppointmentFormDialog, type AppointmentDefaults } from '@/components/appointments/appointment-form-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { closedIntervals, gridBounds, layoutLanes, weekStart } from '@/lib/calendar';
import { formatIsoDay, formatLongDate, formatPhone, formatWeekday, todayIso } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { CALENDAR_COLOR_CLASSES, useBranches, usePractitionerName, usePractitioners, useScheduleSettings } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

type View = 'day' | 'week' | 'list';
const PX_PER_MIN = 1.2;
const SLOT_MIN = 30;

interface Column {
  key: string;
  date: string;
  practitioner: PractitionerDto;
  title: string;
  subtitle?: string;
  items: AppointmentDto[];
}

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function EventCard({ a, onOpen, lines }: { a: AppointmentDto; onOpen: () => void; lines: number }) {
  const { t } = useI18n();
  const color = CALENDAR_COLOR_CLASSES[a.type?.color ?? a.practitioner.color];
  const inactive = a.status === 'CANCELLED' || a.status === 'NO_SHOW';
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'h-full w-full overflow-hidden rounded-md border-s-4 px-1.5 py-0.5 text-start text-xs leading-tight shadow-sm transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        color.event,
        inactive && 'opacity-60',
      )}
    >
      <span className="flex items-baseline justify-between gap-1">
        <span className="shrink-0 tabular font-medium" dir="ltr">{a.startTime}–{a.endTime}</span>
        {a.status !== 'SCHEDULED' && <span className="truncate text-[10px] font-semibold uppercase tracking-wide">{t(`appointmentStatuses.${a.status}`)}</span>}
      </span>
      <span className={cn('block truncate font-semibold', inactive && 'line-through')}>
        {a.patient.lastName} {a.patient.firstName}
      </span>
      {lines >= 3 && (a.type?.name || a.reason) && <span className="block truncate">{a.type?.name ?? a.reason}</span>}
    </button>
  );
}

function TimeGrid({
  columns,
  bounds,
  onSlot,
  onOpen,
}: {
  columns: Column[];
  bounds: { start: number; end: number };
  onSlot: ((c: Column, time: string) => void) | null;
  onOpen: (a: AppointmentDto) => void;
}) {
  const { t, locale } = useI18n();
  const schedule = useScheduleSettings();
  const now = useNow();
  const today = todayIso(now);
  // Clinic time, whatever the browser's timezone.
  const clinicNow = timeToMinutes(localTime(now, DEFAULT_TIMEZONE));
  const height = (bounds.end - bounds.start) * PX_PER_MIN;
  const hours: number[] = [];
  for (let m = bounds.start; m < bounds.end; m += 60) hours.push(m);
  const slots: number[] = [];
  for (let m = bounds.start; m < bounds.end; m += SLOT_MIN) slots.push(m);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-fit">
        {/* Column headers */}
        <div className="sticky top-0 z-20 flex border-b bg-card">
          <div className="w-14 shrink-0" />
          {columns.map((c) => (
            <div key={c.key} className={cn('min-w-36 flex-1 border-s px-2 py-2 text-center', c.date === today && columns.some((x) => x.date !== c.date) && 'bg-secondary/60')}>
              <p className="truncate text-sm font-semibold">{c.title}</p>
              {c.subtitle && <p className="truncate text-xs text-muted-foreground">{c.subtitle}</p>}
            </div>
          ))}
        </div>
        <div className="flex">
          {/* Hour labels */}
          <div className="relative w-14 shrink-0" style={{ height }} aria-hidden>
            {hours.map((m) => (
              <span key={m} className="absolute end-2 -translate-y-1/2 text-[11px] tabular text-muted-foreground" style={{ top: (m - bounds.start) * PX_PER_MIN }} dir="ltr">
                {m === bounds.start ? '' : minutesToTime(m)}
              </span>
            ))}
          </div>
          {columns.map((c) => {
            const lanes = layoutLanes(c.items);
            const closed = closedIntervals(c.date, schedule.data?.workingHours, bounds.start, bounds.end);
            return (
              <div key={c.key} className="relative min-w-36 flex-1 border-s" style={{ height }}>
                {/* Closed hours */}
                {closed.map(([s, e]) => (
                  <div
                    key={s}
                    className="absolute inset-x-0 bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--color-muted)_6px_8px)] opacity-70"
                    style={{ top: (s - bounds.start) * PX_PER_MIN, height: (e - s) * PX_PER_MIN }}
                    aria-hidden
                  />
                ))}
                {/* Grid lines */}
                {slots.map((m) => (
                  <div key={m} className={cn('absolute inset-x-0 border-t', m % 60 === 0 ? 'border-border' : 'border-dashed border-border/50')} style={{ top: (m - bounds.start) * PX_PER_MIN }} aria-hidden />
                ))}
                {/* Free slots: real buttons, so booking works with the keyboard too */}
                {onSlot &&
                  slots.map((m) => {
                    const time = minutesToTime(m);
                    return (
                      <button
                        key={`slot-${m}`}
                        type="button"
                        className="group absolute inset-x-0 z-0 hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-none"
                        style={{ top: (m - bounds.start) * PX_PER_MIN, height: SLOT_MIN * PX_PER_MIN }}
                        aria-label={`${t('appointments.add')} · ${c.title} · ${formatIsoDay(c.date)} ${time}`}
                        onClick={() => onSlot(c, time)}
                      >
                        <span className="hidden ps-1 text-start text-[11px] text-primary group-hover:block group-focus-visible:block" dir="ltr">
                          + {time}
                        </span>
                      </button>
                    );
                  })}
                {/* Appointments */}
                {c.items.map((a) => {
                  const l = lanes.get(a.id) ?? { lane: 0, lanes: 1 };
                  const top = (timeToMinutes(a.startTime) - bounds.start) * PX_PER_MIN;
                  const h = Math.max(a.durationMinutes * PX_PER_MIN, 22);
                  return (
                    <div
                      key={a.id}
                      className="absolute z-10 p-px"
                      style={{ top, height: h, insetInlineStart: `${(l.lane / l.lanes) * 100}%`, width: `${100 / l.lanes}%` }}
                    >
                      <EventCard a={a} lines={Math.floor((h - 6) / 15)} onOpen={() => onOpen(a)} />
                    </div>
                  );
                })}
                {/* Current time */}
                {c.date === today && clinicNow >= bounds.start && clinicNow < bounds.end && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive" style={{ top: (clinicNow - bounds.start) * PX_PER_MIN }} aria-hidden>
                    <span className="absolute -start-1 -top-1 size-2 rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <p className="sr-only">{formatLongDate(columns[0]?.date ?? today, locale)}</p>
    </div>
  );
}

function ListView({ dates, items, onOpen }: { dates: string[]; items: AppointmentDto[]; onOpen: (a: AppointmentDto) => void }) {
  const { t, locale } = useI18n();
  const drName = usePractitionerName();
  const byDate = dates.map((d) => ({ date: d, items: items.filter((a) => a.date === d) })).filter((g) => g.items.length);
  if (!byDate.length) return <EmptyState icon={CalendarX} title={t('appointments.empty')} />;
  return (
    <div className="divide-y">
      {byDate.map((g) => (
        <section key={g.date}>
          <h3 className="sticky top-0 z-10 bg-muted px-4 py-2 text-sm font-semibold first-letter:uppercase">{formatLongDate(g.date, locale)}</h3>
          <ul className="divide-y">
            {g.items.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => onOpen(a)} className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-muted/50 focus-visible:bg-muted focus-visible:outline-none">
                  <span className={cn('mt-1 h-10 w-1 shrink-0 rounded-full', CALENDAR_COLOR_CLASSES[a.type?.color ?? a.practitioner.color].swatch)} aria-hidden />
                  <span className="w-24 shrink-0 tabular text-sm font-medium" dir="ltr">{a.startTime}–{a.endTime}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate font-medium', (a.status === 'CANCELLED' || a.status === 'NO_SHOW') && 'line-through')}>
                      {a.patient.lastName} {a.patient.firstName}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {drName(a.practitioner)}
                      {a.room && ` · ${a.room.name}`}
                      {(a.type?.name || a.reason) && ` · ${a.type?.name ?? a.reason}`}
                      {' · '}
                      <span dir="ltr">{formatPhone(a.patient.phone)}</span>
                    </span>
                  </span>
                  <AppointmentStatusBadge status={a.status} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AppointmentsPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const drName = usePractitionerName();
  const branches = useBranches();
  const schedule = useScheduleSettings();
  const [view, setView] = useState<View>('day');
  const [date, setDate] = useState(() => todayIso());
  const [branchId, setBranchId] = useState('');
  const [practitionerId, setPractitionerId] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [creating, setCreating] = useState<AppointmentDefaults | null>(null);
  const [editing, setEditing] = useState<AppointmentDto | null>(null);
  const [selected, setSelected] = useState<AppointmentDto | null>(null);

  // Lists read better than a time grid on phones.
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setView('list');
  }, []);
  useEffect(() => {
    if (!branchId && branches.data?.length) setBranchId((branches.data.find((b) => b.isMain) ?? branches.data[0])!.id);
  }, [branchId, branches.data]);

  const practitioners = usePractitioners({ branchId: branchId || undefined });
  const activePractitioners = useMemo(() => (practitioners.data ?? []).filter((p) => p.isActive), [practitioners.data]);
  // The week view shows one practitioner at a time.
  const weekPractitioner = activePractitioners.find((p) => p.id === practitionerId) ?? activePractitioners[0];

  const range = view === 'day' ? { from: date, to: date } : { from: weekStart(date), to: addDaysIso(weekStart(date), 6) };
  const dates = eachIsoDate(range.from, range.to);
  const queryPractitioner = view === 'week' ? weekPractitioner?.id : practitionerId || undefined;
  const appointments = useQuery({
    queryKey: ['appointments', 'calendar', { ...range, branchId, practitionerId: queryPractitioner, showCancelled }],
    queryFn: () =>
      api<AppointmentDto[]>('/appointments', {
        query: { from: range.from, to: range.to, branchId, practitionerId: queryPractitioner, includeCancelled: showCancelled },
      }),
    enabled: Boolean(branchId) && (view !== 'week' || Boolean(weekPractitioner)),
    placeholderData: keepPreviousData,
  });
  const items = appointments.data ?? [];

  const columns: Column[] = (() => {
    if (view === 'day') {
      const shown = practitionerId ? activePractitioners.filter((p) => p.id === practitionerId) : activePractitioners;
      return shown.map((p) => ({ key: p.id, date, practitioner: p, title: drName(p), subtitle: t(`specialties.${p.specialty}`), items: items.filter((a) => a.practitioner.id === p.id) }));
    }
    if (view === 'week' && weekPractitioner) {
      return dates.map((d) => ({
        key: d,
        date: d,
        practitioner: weekPractitioner,
        title: formatWeekday(d, locale),
        subtitle: formatIsoDay(d),
        items: items.filter((a) => a.date === d),
      }));
    }
    return [];
  })();

  const bounds = gridBounds(view === 'day' ? [date] : dates, schedule.data?.workingHours, items);
  const canCreate = can(me, 'appointments.create');
  const step = view === 'day' ? 1 : 7;
  const label = view === 'day' ? formatLongDate(date, locale) : t('appointments.weekOf', { date: formatIsoDay(range.from, true) });

  return (
    <>
      <PageHeader
        title={t('appointments.title')}
        actions={
          canCreate ? (
            <Button onClick={() => setCreating({ branchId, date, practitionerId: view === 'week' ? weekPractitioner?.id : practitionerId || undefined })}>
              <Plus /> {t('appointments.add')}
            </Button>
          ) : null
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label={t('common.previous')} onClick={() => setDate(addDaysIso(date, -step))}>
              <ChevronLeft className="rtl:rotate-180" />
            </Button>
            <Button variant="outline" onClick={() => setDate(todayIso())}>{t('appointments.today')}</Button>
            <Button variant="outline" size="icon" aria-label={t('common.next')} onClick={() => setDate(addDaysIso(date, step))}>
              <ChevronRight className="rtl:rotate-180" />
            </Button>
          </div>
          <h2 className="min-w-48 flex-1 text-base font-semibold first-letter:uppercase" aria-live="polite">{label}</h2>
          <Input type="date" dir="ltr" className="w-40" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('appointments.date')} />
          <div role="group" aria-label={t('appointments.title')} className="inline-flex rounded-md border p-0.5">
            {(['day', 'week', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn('rounded px-3 py-1.5 text-sm font-medium transition-colors', view === v ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
              >
                {t(`appointments.${v}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          {branches.data && branches.data.length > 1 && (
            <NativeSelect className="w-48" value={branchId} onChange={(e) => { setBranchId(e.target.value); setPractitionerId(''); }} aria-label={t('appointments.branch')}>
              {branches.data.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
          <NativeSelect
            className="w-56"
            value={view === 'week' ? (weekPractitioner?.id ?? '') : practitionerId}
            onChange={(e) => setPractitionerId(e.target.value)}
            aria-label={t('appointments.practitioner')}
          >
            {view !== 'week' && <option value="">{t('appointments.allPractitioners')}</option>}
            {activePractitioners.map((p) => <option key={p.id} value={p.id}>{drName(p)}</option>)}
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
            {t('appointments.showCancelled')}
          </label>
          {canCreate && view !== 'list' && <p className="ms-auto hidden text-xs text-muted-foreground lg:block">{t('appointments.slotHint')}</p>}
        </div>

        {appointments.error && <Alert variant="error" className="m-3">{errorMessage(i18n, appointments.error)}</Alert>}
        {practitioners.data && activePractitioners.length === 0 ? (
          <EmptyState icon={CalendarX} title={t('appointments.noPractitioners')} />
        ) : !appointments.data && !appointments.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : view === 'list' ? (
          <ListView dates={dates} items={items} onOpen={setSelected} />
        ) : (
          <div className={cn('transition-opacity', appointments.isFetching && 'opacity-70')}>
            <TimeGrid
              columns={columns}
              bounds={bounds}
              onOpen={setSelected}
              onSlot={canCreate ? (c, time) => setCreating({ branchId, date: c.date, startTime: time, practitionerId: c.practitioner.id }) : null}
            />
          </div>
        )}
      </Card>

      <AppointmentFormDialog
        open={Boolean(creating) || Boolean(editing)}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(null);
            setEditing(null);
          }
        }}
        appointment={editing}
        defaults={creating ?? undefined}
      />
      <AppointmentDetailsDialog
        appointment={selected}
        onClose={() => setSelected(null)}
        onEdit={(a) => {
          setSelected(null);
          setEditing(a);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="appointments.view">
      <AppointmentsPage />
    </RequirePermission>
  );
}
