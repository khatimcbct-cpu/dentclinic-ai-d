'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { SPECIALTIES, practitionerSchema, type Paginated, type PractitionerDto, type UserDto } from '@dentclinic/shared';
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
  NativeSelect,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Stethoscope, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { CheckboxList } from '@/components/checkbox-list';
import { ColorPicker } from '@/components/color-picker';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatPhone } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { CALENDAR_COLOR_CLASSES, useBranches, usePractitionerName, usePractitioners } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

type FormInput = z.input<typeof practitionerSchema>;
type FormOutput = z.output<typeof practitionerSchema>;

function PractitionerDialog({ practitioner, onClose }: { practitioner: PractitionerDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const branches = useBranches();
  const existing = practitioner === 'new' ? null : practitioner;
  const users = useQuery({
    queryKey: ['users', { status: 'active', pageSize: 100 }],
    queryFn: () => api<Paginated<UserDto>>('/users', { query: { status: 'active', pageSize: 100 } }),
    enabled: can(me, 'users.view'),
  });

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(practitionerSchema),
    defaultValues: {
      firstName: existing?.firstName ?? '',
      lastName: existing?.lastName ?? '',
      specialty: existing?.specialty ?? 'GENERAL',
      phone: existing?.phone ?? '',
      email: existing?.email ?? '',
      color: existing?.color ?? 'blue',
      userId: existing?.userId ?? '',
      branchIds: existing?.branchIds ?? (branches.data?.length === 1 ? [branches.data[0]!.id] : []),
      isActive: existing?.isActive ?? true,
    },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);

  const mutation = useMutation({
    mutationFn: (v: FormOutput) =>
      existing ? api<PractitionerDto>(`/practitioners/${existing.id}`, { method: 'PUT', body: v }) : api<PractitionerDto>('/practitioners', { method: 'POST', body: v }),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['practitioners'] });
      onClose();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'practitioners.editTitle' : 'practitioners.createTitle')}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('fields.lastName')} error={err(errors.lastName?.message)}>
              <Input autoComplete="off" {...form.register('lastName')} />
            </FormField>
            <FormField label={t('fields.firstName')} error={err(errors.firstName?.message)}>
              <Input autoComplete="off" {...form.register('firstName')} />
            </FormField>
            <FormField label={t('practitioners.specialty')} error={err(errors.specialty?.message)}>
              <NativeSelect {...form.register('specialty')}>
                {SPECIALTIES.map((s) => <option key={s} value={s}>{t(`specialties.${s}`)}</option>)}
              </NativeSelect>
            </FormField>
            {users.data && (
              <FormField label={t('practitioners.linkedUser')} hint={t('practitioners.linkedUserHint')} error={err(errors.userId?.message)}>
                <NativeSelect {...form.register('userId')}>
                  <option value="">{t('common.none')}</option>
                  {users.data.items.map((u) => <option key={u.id} value={u.id}>{u.firstName} {u.lastName}</option>)}
                </NativeSelect>
              </FormField>
            )}
            <FormField label={t('fields.phone')} optionalLabel={t('common.optional')} error={err(errors.phone?.message)}>
              <Input type="tel" dir="ltr" {...form.register('phone')} />
            </FormField>
            <FormField label={t('fields.email')} optionalLabel={t('common.optional')} error={err(errors.email?.message)}>
              <Input type="email" dir="ltr" {...form.register('email')} />
            </FormField>
          </div>
          <div className="grid gap-1.5">
            <Label>{t('practitioners.color')}</Label>
            <Controller control={form.control} name="color" render={({ field }) => <ColorPicker label={t('practitioners.color')} value={field.value ?? 'blue'} onChange={field.onChange} />} />
          </div>
          <div className="grid gap-1.5">
            <Label>{t('fields.branches')}</Label>
            <Controller
              control={form.control}
              name="branchIds"
              render={({ field }) => <CheckboxList items={(branches.data ?? []).map((b) => ({ id: b.id, label: b.name }))} value={field.value ?? []} onChange={field.onChange} />}
            />
            {errors.branchIds && <p role="alert" className="text-xs font-medium text-destructive">{err(errors.branchIds.message)}</p>}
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

function PractitionersPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const drName = usePractitionerName();
  const practitioners = usePractitioners({ includeInactive: true });
  const branches = useBranches();
  const manage = can(me, 'practitioners.manage');
  const [editing, setEditing] = useState<PractitionerDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PractitionerDto | null>(null);
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name;

  const remove = useMutation({
    mutationFn: (p: PractitionerDto) => api<void>(`/practitioners/${p.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['practitioners'] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(errorMessage(i18n, e));
    },
  });

  return (
    <>
      <PageHeader
        title={t('practitioners.title')}
        description={t('practitioners.subtitle')}
        actions={manage ? <Button onClick={() => setEditing('new')}><Plus /> {t('practitioners.add')}</Button> : null}
      />
      <Card>
        {practitioners.error && <Alert variant="error" className="m-3">{errorMessage(i18n, practitioners.error)}</Alert>}
        {!practitioners.data && !practitioners.error ? (
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : practitioners.data?.length === 0 ? (
          <EmptyState icon={Stethoscope} title={t('practitioners.empty')}>
            {manage && <Button size="sm" onClick={() => setEditing('new')}><Plus /> {t('practitioners.add')}</Button>}
          </EmptyState>
        ) : practitioners.data ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('fields.fullName')}</TableHead>
                <TableHead className="hidden sm:table-cell">{t('practitioners.specialty')}</TableHead>
                <TableHead className="hidden md:table-cell">{t('fields.branches')}</TableHead>
                <TableHead className="hidden lg:table-cell">{t('fields.phone')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                {manage && <TableHead className="w-24"><span className="sr-only">{t('common.actions')}</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {practitioners.data.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span className={`size-3 shrink-0 rounded-full ${CALENDAR_COLOR_CLASSES[p.color].swatch}`} aria-hidden />
                      {drName(p)}
                    </span>
                    {p.userName && <p className="ms-5 text-xs text-muted-foreground">{p.userName}</p>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{t(`specialties.${p.specialty}`)}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-wrap gap-1">{p.branchIds.map((id) => branchName(id) && <Badge key={id} variant="outline">{branchName(id)}</Badge>)}</div>
                  </TableCell>
                  <TableCell className="hidden tabular lg:table-cell" dir="ltr">{formatPhone(p.phone)}</TableCell>
                  <TableCell><Badge variant={p.isActive ? 'success' : 'outline'}>{p.isActive ? t('common.active') : t('common.inactive')}</Badge></TableCell>
                  {manage && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(p)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(p)}><Trash2 /></Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Card>
      {editing && <PractitionerDialog practitioner={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('practitioners.deleteConfirm', { name: deleting ? drName(deleting) : '' })}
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
    <RequirePermission permission="practitioners.view">
      <PractitionersPage />
    </RequirePermission>
  );
}
