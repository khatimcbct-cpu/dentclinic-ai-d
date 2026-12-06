'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { appointmentTypeSchema, type AppointmentTypeDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  Label,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ColorPicker } from '@/components/color-picker';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { CALENDAR_COLOR_CLASSES, useAppointmentTypes } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

type FormInput = z.input<typeof appointmentTypeSchema>;
type FormOutput = z.output<typeof appointmentTypeSchema>;

function TypeDialog({ type, onClose }: { type: AppointmentTypeDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const existing = type === 'new' ? null : type;
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(appointmentTypeSchema),
    defaultValues: { name: existing?.name ?? '', durationMinutes: existing?.durationMinutes ?? 30, color: existing?.color ?? 'blue', isActive: existing?.isActive ?? true },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  const mutation = useMutation({
    mutationFn: (v: FormOutput) =>
      existing ? api<AppointmentTypeDto>(`/appointment-types/${existing.id}`, { method: 'PUT', body: v }) : api<AppointmentTypeDto>('/appointment-types', { method: 'POST', body: v }),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['appointment-types'] });
      onClose();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'appointmentTypes.editTitle' : 'appointmentTypes.createTitle')}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <FormField label={t('fields.name')} error={err(errors.name?.message)}>
            <Input {...form.register('name')} />
          </FormField>
          <FormField label={t('appointmentTypes.duration')} error={err(errors.durationMinutes?.message)}>
            <Input type="number" min={5} max={480} step={5} dir="ltr" {...form.register('durationMinutes')} />
          </FormField>
          <div className="grid gap-1.5">
            <Label>{t('practitioners.color')}</Label>
            <Controller control={form.control} name="color" render={({ field }) => <ColorPicker label={t('practitioners.color')} value={field.value ?? 'blue'} onChange={field.onChange} />} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox {...form.register('isActive')} /> {t('common.active')}
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending}>{t(existing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AppointmentTypesPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const types = useAppointmentTypes(true);
  const manage = can(me, 'settings.update');
  const [editing, setEditing] = useState<AppointmentTypeDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AppointmentTypeDto | null>(null);
  const remove = useMutation({
    mutationFn: (x: AppointmentTypeDto) => api<void>(`/appointment-types/${x.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['appointment-types'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  return (
    <>
      <PageHeader
        title={t('appointmentTypes.title')}
        description={t('appointmentTypes.subtitle')}
        actions={manage ? <Button onClick={() => setEditing('new')}><Plus /> {t('appointmentTypes.add')}</Button> : null}
      />
      <Card>
        {types.error && <Alert variant="error" className="m-3">{errorMessage(i18n, types.error)}</Alert>}
        {!types.data && !types.error ? (
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : types.data?.length === 0 ? (
          <EmptyState icon={ClipboardList} title={t('appointmentTypes.empty')} />
        ) : types.data ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('fields.name')}</TableHead>
                <TableHead>{t('appointments.duration')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                {manage && <TableHead className="w-24"><span className="sr-only">{t('common.actions')}</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {types.data.map((x) => (
                <TableRow key={x.id}>
                  <TableCell>
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span className={`size-3 rounded-full ${CALENDAR_COLOR_CLASSES[x.color].swatch}`} aria-hidden />
                      {x.name}
                    </span>
                  </TableCell>
                  <TableCell className="tabular">{t('appointmentTypes.minutes', { count: x.durationMinutes })}</TableCell>
                  <TableCell><Badge variant={x.isActive ? 'success' : 'outline'}>{x.isActive ? t('common.active') : t('common.inactive')}</Badge></TableCell>
                  {manage && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(x)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(x)}><Trash2 /></Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Card>
      {editing && <TypeDialog type={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('appointmentTypes.deleteConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="appointments.view">
      <AppointmentTypesPage />
    </RequirePermission>
  );
}
