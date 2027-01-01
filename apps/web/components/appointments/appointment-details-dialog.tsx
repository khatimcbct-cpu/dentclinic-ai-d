'use client';
import { STATUS_TRANSITIONS, type AppointmentDto, type AppointmentStatus } from '@dentclinic/shared';
import type { MessageKey } from '@dentclinic/translations';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, CalendarCheck, CheckCircle2, DoorOpen, FileUser, MessageCircle, Pencil, Play, Receipt, Undo2, UserX } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { SendTemplateDialog, useMessagingStatus } from '@/components/communications/messaging';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { api } from '@/lib/api';
import { formatIsoDay, formatPhone } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { CALENDAR_COLOR_CLASSES, STATUS_BADGE, usePractitionerName } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

/** Forward status actions, in the order they are shown. Cancel / no-show are separate. */
const PROGRESS_ACTIONS: { to: AppointmentStatus; label: MessageKey; icon: typeof Play }[] = [
  { to: 'CONFIRMED', label: 'appointments.confirm', icon: CalendarCheck },
  { to: 'ARRIVED', label: 'appointments.arrive', icon: DoorOpen },
  { to: 'IN_PROGRESS', label: 'appointments.start', icon: Play },
  { to: 'COMPLETED', label: 'appointments.complete', icon: CheckCircle2 },
  { to: 'SCHEDULED', label: 'appointments.unconfirm', icon: Undo2 },
];

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const { t } = useI18n();
  return <Badge variant={STATUS_BADGE[status]}>{t(`appointmentStatuses.${status}`)}</Badge>;
}

interface Props {
  appointment: AppointmentDto | null;
  onClose: () => void;
  onEdit: (a: AppointmentDto) => void;
}

export function AppointmentDetailsDialog({ appointment, onClose, onEdit }: Props) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const drName = usePractitionerName();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [noShowOpen, setNoShowOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const messaging = useMessagingStatus();

  const refresh = async (a: AppointmentDto) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      queryClient.invalidateQueries({ queryKey: ['patient', a.patient.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const status = useMutation({
    mutationFn: ({ to, reason }: { to: AppointmentStatus; reason?: string }) => {
      const cancelling = to === 'CANCELLED' || to === 'NO_SHOW';
      return api<AppointmentDto>(`/appointments/${appointment!.id}/${cancelling ? 'cancel' : 'status'}`, {
        method: 'POST',
        body: { status: to, cancelReason: reason ?? '' },
      });
    },
    onSuccess: async (a) => {
      toast.success(t('appointments.statusChanged'));
      setCancelOpen(false);
      setNoShowOpen(false);
      setCancelReason('');
      await refresh(a);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  if (!appointment) return null;
  const a = appointment;
  const allowed = STATUS_TRANSITIONS[a.status];
  const isFuture = new Date(a.startAt).getTime() > Date.now();
  const canUpdate = can(me, 'appointments.update');
  const canCancel = can(me, 'appointments.cancel');
  const editable = canUpdate && a.status !== 'CANCELLED' && a.status !== 'NO_SHOW';
  const patientName = `${a.patient.lastName} ${a.patient.firstName}`;
  // Templates about an appointment only make sense before it takes place (or for a cancellation).
  const canWhatsapp = can(me, 'communications.send') && Boolean(messaging.data?.whatsappEnabled) && (isFuture || a.status === 'CANCELLED');

  const rows: [string, React.ReactNode][] = [
    [t('appointments.date'), <span key="d" className="tabular" dir="ltr">{formatIsoDay(a.date, true)} · {a.startTime}–{a.endTime}</span>],
    [
      t('appointments.practitioner'),
      <span key="p" className="inline-flex items-center gap-2">
        <span className={`size-2.5 rounded-full ${CALENDAR_COLOR_CLASSES[a.practitioner.color].swatch}`} aria-hidden />
        {drName(a.practitioner)}
      </span>,
    ],
    [t('appointments.branch'), a.branchName],
    [t('appointments.room'), a.room?.name ?? t('appointments.noRoom')],
    [t('appointments.type'), a.type?.name ?? t('appointments.noType')],
    [t('appointments.source'), t(`appointmentSources.${a.source}`)],
  ];
  if (a.reason) rows.push([t('appointments.reason'), a.reason]);
  if (a.notes) rows.push([t('appointments.notes'), <span key="n" className="whitespace-pre-line">{a.notes}</span>]);
  if (a.cancelReason) rows.push([t('appointments.cancelReason'), a.cancelReason]);

  return (
    <>
      <Dialog open={!cancelOpen && !noShowOpen && !whatsappOpen} onOpenChange={(o) => !o && onClose()}>
        <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('appointments.detailsTitle')}</DialogTitle>
          </DialogHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">{patientName}</p>
              <p className="text-xs text-muted-foreground">
                <span dir="ltr">{a.patient.fileNumber}</span> · <span dir="ltr">{formatPhone(a.patient.phone)}</span>
              </p>
            </div>
            <AppointmentStatusBadge status={a.status} />
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {canUpdate && (
            <div className="flex flex-wrap gap-2">
              {PROGRESS_ACTIONS.filter((x) => allowed.includes(x.to)).map(({ to, label, icon: Icon }) => (
                <Button
                  key={to}
                  size="sm"
                  variant={to === 'SCHEDULED' ? 'outline' : 'secondary'}
                  loading={status.isPending && status.variables?.to === to}
                  disabled={status.isPending}
                  onClick={() => status.mutate({ to })}
                >
                  <Icon /> {t(label)}
                </Button>
              ))}
            </div>
          )}

          <DialogFooter className="sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {canCancel && allowed.includes('CANCELLED') && (
                <Button size="sm" variant="outline" className="text-destructive" onClick={() => setCancelOpen(true)}>
                  <Ban /> {t('appointments.cancel')}
                </Button>
              )}
              {canCancel && allowed.includes('NO_SHOW') && !isFuture && (
                <Button size="sm" variant="outline" className="text-destructive" onClick={() => setNoShowOpen(true)}>
                  <UserX /> {t('appointments.noShow')}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {canWhatsapp && (
                <Button size="sm" variant="ghost" onClick={() => setWhatsappOpen(true)}>
                  <MessageCircle /> {t('communications.sendWhatsapp')}
                </Button>
              )}
              {a.status === 'COMPLETED' && can(me, 'finance.invoice') && (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/invoices/new?appointmentId=${a.id}`}>
                    <Receipt /> {t('invoices.createFromAppointment')}
                  </Link>
                </Button>
              )}
              {can(me, 'patients.view') && (
                <Button size="sm" variant="ghost" asChild>
                  <Link href={`/patients/${a.patient.id}`}>
                    <FileUser /> {t('appointments.openPatient')}
                  </Link>
                </Button>
              )}
              {editable && (
                <Button size="sm" onClick={() => onEdit(a)}>
                  <Pencil /> {t('common.edit')}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('appointments.cancelTitle')}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">
            {patientName} · <span dir="ltr">{formatIsoDay(a.date, true)} {a.startTime}</span>
          </p>
          <FormField label={t('appointments.cancelReason')} optionalLabel={t('common.optional')}>
            <Textarea rows={2} maxLength={255} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          </FormField>
          {status.error && <Alert variant="error">{errorMessage(i18n, status.error)}</Alert>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>{t('common.back')}</Button>
            <Button variant="destructive" loading={status.isPending} onClick={() => status.mutate({ to: 'CANCELLED', reason: cancelReason })}>
              {t('appointments.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SendTemplateDialog
        open={whatsappOpen}
        onOpenChange={setWhatsappOpen}
        patientId={a.patient.id}
        appointmentId={a.id}
        defaultPurpose={a.status === 'CANCELLED' ? 'APPOINTMENT_CANCELLATION' : 'APPOINTMENT_REMINDER'}
      />
      <ConfirmDialog
        open={noShowOpen}
        onOpenChange={setNoShowOpen}
        title={t('appointments.noShow')}
        description={t('appointments.noShowConfirm', { name: patientName })}
        confirmLabel={t('appointments.noShow')}
        destructive
        loading={status.isPending}
        onConfirm={() => status.mutate({ to: 'NO_SHOW' })}
      />
    </>
  );
}
