'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  APPOINTMENT_SOURCES,
  RESCHEDULABLE_STATUSES,
  appointmentSchema,
  minutesToTime,
  timeToMinutes,
  weekdayOf,
  type AppointmentDto,
  type PatientSummaryDto,
} from '@dentclinic/shared';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  NativeSelect,
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { PatientPicker } from '@/components/patient-picker';
import { api } from '@/lib/api';
import { todayIso } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import {
  useAppointmentTypes,
  useBranches,
  usePractitionerName,
  usePractitioners,
  useRooms,
  useScheduleSettings,
} from '@/lib/scheduling';

type FormInput = z.input<typeof appointmentSchema>;
type FormOutput = z.output<typeof appointmentSchema>;

export interface AppointmentDefaults {
  patient?: PatientSummaryDto | null;
  branchId?: string;
  practitionerId?: string;
  date?: string;
  startTime?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: AppointmentDto | null;
  defaults?: AppointmentDefaults;
  onSaved?: (a: AppointmentDto) => void;
}

/**
 * Create or edit an appointment. Conflicts are checked by the server inside a locked
 * transaction. The form is mounted only while open, so each opening starts fresh.
 */
export function AppointmentFormDialog(props: Props) {
  const { t } = useI18n();
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        closeLabel={t('common.close')}
        className="max-w-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {t(props.appointment ? 'appointments.editTitle' : 'appointments.createTitle')}
          </DialogTitle>
        </DialogHeader>
        {props.open && <AppointmentForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function AppointmentForm({ onOpenChange, appointment, defaults, onSaved }: Props) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const branches = useBranches();
  const schedule = useScheduleSettings();
  const types = useAppointmentTypes();
  const drName = usePractitionerName();
  const editing = Boolean(appointment);
  const locked = appointment ? !RESCHEDULABLE_STATUSES.includes(appointment.status) : false;

  const [patient, setPatient] = useState<PatientSummaryDto | null>(() =>
    appointment
      ? {
          id: appointment.patient.id,
          fileNumber: appointment.patient.fileNumber,
          firstName: appointment.patient.firstName,
          lastName: appointment.patient.lastName,
          phone: appointment.patient.phone,
          firstNameAr: null,
          lastNameAr: null,
          sex: 'MALE',
          dateOfBirth: null,
          isArchived: false,
        }
      : (defaults?.patient ?? null),
  );

  const [initial] = useState<FormInput>(() => {
    if (appointment) {
      return {
        branchId: appointment.branchId,
        patientId: appointment.patient.id,
        practitionerId: appointment.practitioner.id,
        roomId: appointment.room?.id ?? '',
        typeId: appointment.type?.id ?? '',
        date: appointment.date,
        startTime: appointment.startTime,
        durationMinutes: appointment.durationMinutes,
        reason: appointment.reason ?? '',
        notes: appointment.notes ?? '',
        source: appointment.source,
      };
    }
    return {
      branchId: defaults?.branchId ?? '',
      patientId: defaults?.patient?.id ?? '',
      practitionerId: defaults?.practitionerId ?? '',
      roomId: '',
      typeId: '',
      date: defaults?.date ?? todayIso(),
      startTime: defaults?.startTime ?? '09:00',
      durationMinutes: schedule.data?.defaultAppointmentMinutes ?? 30,
      reason: '',
      notes: '',
      source: 'FRONT_DESK',
    };
  });

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: initial,
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);

  // Default to the only branch the user can use.
  const branchId = form.watch('branchId');
  useEffect(() => {
    if (!branchId && branches.data?.length) form.setValue('branchId', branches.data[0]!.id);
  }, [branchId, branches.data, form]);

  const practitioners = usePractitioners({ branchId: branchId || undefined });
  const rooms = useRooms({ branchId: branchId || undefined });

  const save = useMutation({
    mutationFn: (v: FormOutput) =>
      appointment
        ? api<AppointmentDto>(`/appointments/${appointment.id}`, { method: 'PUT', body: v })
        : api<AppointmentDto>('/appointments', { method: 'POST', body: v }),
    onSuccess: async (a) => {
      toast.success(t(editing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['patient', a.patient.id] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onSaved?.(a);
      onOpenChange(false);
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });

  // Non-blocking warning: the clinic may exceptionally see a patient outside opening hours.
  const [date, startTime, duration] = form.watch(['date', 'startTime', 'durationMinutes']);
  const outsideHours = useMemo(() => {
    const wh = schedule.data?.workingHours;
    if (!wh || !date || !/^\d{2}:\d{2}$/.test(startTime ?? '')) return false;
    const day = wh[weekdayOf(date)];
    if (!day.open) return true;
    const start = timeToMinutes(startTime!);
    return (
      start < timeToMinutes(day.start) || start + Number(duration || 0) > timeToMinutes(day.end)
    );
  }, [schedule.data, date, startTime, duration]);

  const endTime =
    /^\d{2}:\d{2}$/.test(startTime ?? '') && Number(duration) > 0
      ? minutesToTime(timeToMinutes(startTime!) + Number(duration))
      : null;
  const activePractitioners = (practitioners.data ?? []).filter(
    (p) => p.isActive || p.id === appointment?.practitioner.id,
  );
  const activeRooms = (rooms.data ?? []).filter(
    (r) => r.isActive || r.id === appointment?.room?.id,
  );

  return (
    <form
      method="post"
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((v) => save.mutate(v))}
    >
      {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}

      <div className="grid gap-1.5">
        <span className="text-sm font-medium">{t('appointments.patient')}</span>
        <Controller
          control={form.control}
          name="patientId"
          render={({ field }) =>
            editing ? (
              <PatientPicker value={patient} onChange={() => undefined} readOnly />
            ) : (
              <PatientPicker
                value={patient}
                invalid={Boolean(errors.patientId)}
                onChange={(p) => {
                  setPatient(p);
                  field.onChange(p?.id ?? '');
                }}
              />
            )
          }
        />
        {errors.patientId && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {err(errors.patientId.message)}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {branches.data && branches.data.length > 1 && (
          <FormField label={t('appointments.branch')} error={err(errors.branchId?.message)}>
            <NativeSelect
              disabled={locked}
              {...form.register('branchId', {
                onChange: () => {
                  form.setValue('practitionerId', '');
                  form.setValue('roomId', '');
                },
              })}
            >
              {branches.data.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        )}
        <FormField
          label={t('appointments.practitioner')}
          error={err(errors.practitionerId?.message)}
        >
          <NativeSelect disabled={locked} {...form.register('practitionerId')}>
            <option value="">{t('fields.selectPlaceholder')}</option>
            {activePractitioners.map((p) => (
              <option key={p.id} value={p.id}>
                {drName(p)}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          label={t('appointments.type')}
          optionalLabel={t('common.optional')}
          error={err(errors.typeId?.message)}
        >
          <NativeSelect
            {...form.register('typeId', {
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                const type = types.data?.find((x) => x.id === e.target.value);
                if (type && !locked) form.setValue('durationMinutes', type.durationMinutes);
              },
            })}
          >
            <option value="">{t('appointments.noType')}</option>
            {types.data
              ?.filter((x) => x.isActive || x.id === appointment?.type?.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {t('appointments.minutes', { count: x.durationMinutes })}
                </option>
              ))}
          </NativeSelect>
        </FormField>
        <FormField label={t('appointments.date')} error={err(errors.date?.message)}>
          <Input type="date" dir="ltr" disabled={locked} {...form.register('date')} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label={t('appointments.startTime')} error={err(errors.startTime?.message)}>
            <Input
              type="time"
              step={300}
              dir="ltr"
              disabled={locked}
              {...form.register('startTime')}
            />
          </FormField>
          <FormField
            label={t('appointments.duration')}
            hint={endTime ? `→ ${endTime}` : undefined}
            error={err(errors.durationMinutes?.message)}
          >
            <Input
              type="number"
              min={5}
              max={480}
              step={5}
              dir="ltr"
              disabled={locked}
              {...form.register('durationMinutes')}
            />
          </FormField>
        </div>
        <FormField
          label={t('appointments.room')}
          optionalLabel={t('common.optional')}
          error={err(errors.roomId?.message)}
        >
          <NativeSelect disabled={locked} {...form.register('roomId')}>
            <option value="">{t('appointments.noRoom')}</option>
            {activeRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label={t('appointments.source')} error={err(errors.source?.message)}>
          <NativeSelect {...form.register('source')}>
            {APPOINTMENT_SOURCES.filter(
              (s) => s !== 'AI_RECEPTIONIST' || appointment?.source === s,
            ).map((s) => (
              <option key={s} value={s}>
                {t(`appointmentSources.${s}`)}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          label={t('appointments.reason')}
          optionalLabel={t('common.optional')}
          error={err(errors.reason?.message)}
          className="sm:col-span-2"
        >
          <Input {...form.register('reason')} />
        </FormField>
        <FormField
          label={t('appointments.notes')}
          optionalLabel={t('common.optional')}
          hint={t('patients.notesHint')}
          error={err(errors.notes?.message)}
          className="sm:col-span-2"
        >
          <Textarea rows={2} {...form.register('notes')} />
        </FormField>
      </div>

      {outsideHours && !locked && <Alert>{t('appointments.outsideHours')}</Alert>}
      {branchId && practitioners.data && activePractitioners.length === 0 && (
        <Alert variant="error">{t('appointments.noPractitioners')}</Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t(editing ? 'common.save' : 'common.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}
