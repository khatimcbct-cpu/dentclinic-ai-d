'use client';
import { ageInYears, type AppointmentDto, type PatientDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, CalendarX, MessagesSquare, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { AppointmentDetailsDialog, AppointmentStatusBadge } from '@/components/appointments/appointment-details-dialog';
import { AppointmentFormDialog } from '@/components/appointments/appointment-form-dialog';
import { ConversationThread } from '@/components/communications/messaging';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { RequirePermission } from '@/components/require-permission';
import { useWilayaName } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatDate, formatIsoDay, formatPhone, todayIso } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { PatientBillingCard } from '@/components/finance/patient-billing-card';
import { usePractitionerName } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';
import { PatientForm } from '../patient-form';

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children || '—'}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular">{value}</p>
    </div>
  );
}

function PatientPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const wilayaName = useWilayaName();
  const drName = usePractitionerName();
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [booking, setBooking] = useState(false);
  const [selected, setSelected] = useState<AppointmentDto | null>(null);
  const [editingAppt, setEditingAppt] = useState<AppointmentDto | null>(null);

  const patient = useQuery({ queryKey: ['patient', id], queryFn: () => api<PatientDto>(`/patients/${id}`) });
  const canSeeAppointments = can(me, 'appointments.view');
  const history = useQuery({
    queryKey: ['appointments', 'patient', id],
    queryFn: () => api<AppointmentDto[]>('/appointments', { query: { patientId: id, includeCancelled: true } }),
    enabled: canSeeAppointments,
  });

  const archive = useMutation({
    mutationFn: (archived: boolean) => api<PatientDto>(`/patients/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST' }),
    onSuccess: async (p) => {
      toast.success(t('common.savedSuccessfully'));
      setArchiving(false);
      queryClient.setQueryData(['patient', id], p);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['patients'] }), queryClient.invalidateQueries({ queryKey: ['appointments'] })]);
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  if (patient.error) return <Alert variant="error">{errorMessage(i18n, patient.error)}</Alert>;
  if (!patient.data) return <div className="grid gap-3"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>;
  const p = patient.data;
  const name = `${p.lastName} ${p.firstName}`;
  const age = p.dateOfBirth ? ageInYears(p.dateOfBirth, todayIso()) : null;

  if (editing) {
    return (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">{t('patients.editTitle')}</h1>
        <PatientForm patient={p} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </div>
    );
  }

  const consents = [
    [t('patients.privacyNotice'), p.privacyNoticeAt],
    [t('patients.smsConsent'), p.smsConsentAt],
    [t('patients.whatsappConsent'), p.whatsappConsentAt],
    [t('patients.marketingConsent'), p.marketingConsentAt],
  ] as const;

  return (
    <>
      <Link href="/patients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> {t('patients.title')}
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
          {(p.lastNameAr || p.firstNameAr) && <p className="text-muted-foreground" dir="rtl" lang="ar">{p.lastNameAr} {p.firstNameAr}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span dir="ltr" className="tabular">{p.fileNumber}</span>
            <span>·</span>
            <span>{t(`sexes.${p.sex}`)}</span>
            {age !== null && (
              <>
                <span>·</span>
                <span>{t('patients.ageYears', { age })}</span>
                {age < 18 && <Badge variant="warning">{t('patients.minor')}</Badge>}
              </>
            )}
            {p.isArchived && <Badge variant="outline">{t('patients.archived')}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(me, 'appointments.create') && !p.isArchived && (
            <Button onClick={() => setBooking(true)}>
              <CalendarPlus /> {t('patients.newAppointment')}
            </Button>
          )}
          {can(me, 'patients.update') && !p.isArchived && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> {t('common.edit')}
            </Button>
          )}
          {can(me, 'patients.archive') &&
            (p.isArchived ? (
              <Button variant="outline" loading={archive.isPending} onClick={() => archive.mutate(false)}>
                <ArchiveRestore /> {t('patients.restore')}
              </Button>
            ) : (
              <Button variant="outline" className="text-destructive" onClick={() => setArchiving(true)}>
                <Archive /> {t('patients.archive')}
              </Button>
            ))}
        </div>
      </div>

      {p.archivedAt && <Alert className="mb-4">{t('patients.archivedBanner', { date: formatDate(p.archivedAt) })}</Alert>}

      {canSeeAppointments && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={t('patients.statUpcoming')} value={p.stats.upcomingAppointments} />
          <Stat label={t('patients.statCompleted')} value={p.stats.completedAppointments} />
          <Stat label={t('patients.statNoShows')} value={p.stats.noShows} />
          <Stat label={t('patients.lastVisit')} value={p.stats.lastVisitAt ? formatDate(p.stats.lastVisitAt) : '—'} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-1">
          <Card>
            <CardHeader className="pb-3"><CardTitle>{t('patients.contact')}</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-3">
                <Info label={t('fields.phone')}>{p.phone && <span dir="ltr">{formatPhone(p.phone)}</span>}</Info>
                {p.phoneSecondary && <Info label={t('patients.phoneSecondary')}><span dir="ltr">{formatPhone(p.phoneSecondary)}</span></Info>}
                {(p.guardianName || p.guardianPhone) && (
                  <Info label={t('patients.guardianName')}>
                    {p.guardianName} {p.guardianPhone && <span dir="ltr" className="text-muted-foreground">{formatPhone(p.guardianPhone)}</span>}
                  </Info>
                )}
                <Info label={t('fields.email')}>{p.email && <span dir="ltr">{p.email}</span>}</Info>
                <Info label={t('fields.address')}>
                  {[p.address, p.commune, p.wilayaCode ? wilayaName(p.wilayaCode) : null].filter(Boolean).join(', ')}
                </Info>
                <Info label={t('patients.preferredLocale')}>{t(`languages.${p.preferredLocale}`)}</Info>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3"><CardTitle>{t('patients.coverage')}</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-3">
                <Info label={t('patients.insuranceType')}>{t(`insurance.${p.insuranceType}`)}</Info>
                {p.insuranceNumber && <Info label={t('patients.insuranceNumber')}><span dir="ltr">{p.insuranceNumber}</span></Info>}
                <Info label={t('patients.source')}>{p.source ? t(`patientSources.${p.source}`) : ''}</Info>
                {p.referredBy && <Info label={t('patients.referredBy')}>{p.referredBy}</Info>}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3"><CardTitle>{t('patients.consents')}</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid gap-2 text-sm">
                {consents.map(([label, at]) => (
                  <li key={label} className="flex items-start gap-2">
                    <Badge variant={at ? 'success' : 'outline'} className="mt-0.5 shrink-0">{at ? t('common.yes') : t('common.no')}</Badge>
                    <span>
                      {label}
                      {at && <span className="ms-1 text-xs text-muted-foreground">({t('patients.consentSince', { date: formatDate(at) })})</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {p.notes && (
                <div className="mt-4 border-t pt-3">
                  <p className="text-xs text-muted-foreground">{t('patients.notes')}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{p.notes}</p>
                </div>
              )}
              <p className="mt-4 text-xs text-muted-foreground">{t('patients.createdOn', { date: formatDate(p.createdAt) })}</p>
            </CardContent>
          </Card>
        </div>

        {canSeeAppointments && (
          <Card className="lg:col-span-2">
            <CardHeader className="pb-3"><CardTitle>{t('patients.appointmentsHistory')}</CardTitle></CardHeader>
            {history.error && <Alert variant="error" className="mx-5 mb-5">{errorMessage(i18n, history.error)}</Alert>}
            {!history.data && !history.error ? (
              <div className="grid gap-2 p-5 pt-0">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
            ) : history.data?.length === 0 ? (
              <EmptyState icon={CalendarX} title={t('patients.noAppointments')} />
            ) : history.data ? (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t('appointments.date')}</TableHead>
                    <TableHead>{t('appointments.practitioner')}</TableHead>
                    <TableHead className="hidden md:table-cell">{t('appointments.type')}</TableHead>
                    <TableHead>{t('common.status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.data.map((a) => (
                    <TableRow key={a.id} className="cursor-pointer" onClick={() => setSelected(a)}>
                      <TableCell className="tabular">
                        <button type="button" className="text-start hover:underline" onClick={(e) => { e.stopPropagation(); setSelected(a); }}>
                          <span dir="ltr">{formatIsoDay(a.date, true)} {a.startTime}</span>
                        </button>
                      </TableCell>
                      <TableCell>{drName(a.practitioner)}</TableCell>
                      <TableCell className="hidden md:table-cell">{a.type?.name ?? a.reason ?? '—'}</TableCell>
                      <TableCell><AppointmentStatusBadge status={a.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </Card>
        )}
        {can(me, 'finance.view') && <PatientBillingCard patientId={p.id} archived={p.isArchived} />}
        {can(me, 'communications.view') && (
          <Card className="flex flex-col lg:col-span-3">
            <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-3">
              <CardTitle>{t('communications.patientCard')}</CardTitle>
              <Button size="sm" variant="ghost" asChild>
                <Link href={`/communications?patient=${p.id}`}><MessagesSquare /> {t('communications.openInbox')}</Link>
              </Button>
            </CardHeader>
            <ConversationThread patientId={p.id} className="max-h-[28rem] border-t" />
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={archiving}
        onOpenChange={setArchiving}
        title={t('patients.archive')}
        description={t('patients.archiveConfirm', { name })}
        confirmLabel={t('patients.archive')}
        destructive
        loading={archive.isPending}
        onConfirm={() => archive.mutate(true)}
      />
      <AppointmentFormDialog
        open={booking || Boolean(editingAppt)}
        onOpenChange={(o) => {
          if (!o) {
            setBooking(false);
            setEditingAppt(null);
          }
        }}
        appointment={editingAppt}
        defaults={{ patient: p }}
      />
      <AppointmentDetailsDialog
        appointment={selected}
        onClose={() => setSelected(null)}
        onEdit={(a) => {
          setSelected(null);
          setEditingAppt(a);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="patients.view">
      <PatientPage />
    </RequirePermission>
  );
}
