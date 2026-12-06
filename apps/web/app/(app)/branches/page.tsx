'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { branchSchema, type BranchDto } from '@dentclinic/shared';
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
  FormField,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoorOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { useWilayaName, WilayaSelect } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatPhone } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useRooms } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';
import { RoomsDialog } from './rooms-dialog';

type FormInput = z.input<typeof branchSchema>;

function BranchDialog({ branch, onClose }: { branch: BranchDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const existing = branch === 'new' ? null : branch;
  const form = useForm<FormInput, unknown, z.output<typeof branchSchema>>({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      name: existing?.name ?? '',
      code: existing?.code ?? '',
      phone: existing?.phone ?? '',
      email: existing?.email ?? '',
      wilayaCode: existing?.wilayaCode ? String(existing.wilayaCode) : '',
      commune: existing?.commune ?? '',
      address: existing?.address ?? '',
      isActive: existing?.isActive ?? true,
    },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  const mutation = useMutation({
    mutationFn: (v: z.output<typeof branchSchema>) =>
      existing ? api<BranchDto>(`/branches/${existing.id}`, { method: 'PUT', body: v }) : api<BranchDto>('/branches', { method: 'POST', body: v }),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      onClose();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{existing ? t('branches.editTitle') : t('branches.createTitle')}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('fields.name')} error={err(errors.name?.message)}>
              <Input {...form.register('name')} />
            </FormField>
            <FormField label={t('fields.code')} hint={t('branches.codeHelp')} error={err(errors.code?.message)}>
              <Input dir="ltr" className="uppercase" {...form.register('code')} />
            </FormField>
            <FormField label={t('fields.phone')} optionalLabel={t('common.optional')} error={err(errors.phone?.message)}>
              <Input type="tel" dir="ltr" {...form.register('phone')} />
            </FormField>
            <FormField label={t('fields.email')} optionalLabel={t('common.optional')} error={err(errors.email?.message)}>
              <Input type="email" dir="ltr" {...form.register('email')} />
            </FormField>
            <FormField label={t('fields.wilaya')} optionalLabel={t('common.optional')} error={err(errors.wilayaCode?.message)}>
              <WilayaSelect {...form.register('wilayaCode')} />
            </FormField>
            <FormField label={t('fields.commune')} optionalLabel={t('common.optional')} error={err(errors.commune?.message)}>
              <Input {...form.register('commune')} />
            </FormField>
            <FormField className="sm:col-span-2" label={t('fields.address')} optionalLabel={t('common.optional')} error={err(errors.address?.message)}>
              <Input {...form.register('address')} />
            </FormField>
          </div>
          {!existing?.isMain && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox {...form.register('isActive')} /> {t('common.active')}
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending}>{t(existing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BranchesPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const wilayaName = useWilayaName();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<BranchDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<BranchDto | null>(null);
  const [roomsFor, setRoomsFor] = useState<BranchDto | null>(null);
  const rooms = useRooms();
  const roomCount = (branchId: string) => rooms.data?.filter((r) => r.branchId === branchId).length ?? 0;
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<BranchDto[]>('/branches') });
  const manage = can(me, 'branches.manage');
  const remove = useMutation({
    mutationFn: (b: BranchDto) => api<void>(`/branches/${b.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  return (
    <>
      <PageHeader
        title={t('branches.title')}
        description={t('branches.subtitle')}
        actions={manage ? <Button onClick={() => setEditing('new')}><Plus /> {t('branches.add')}</Button> : null}
      />
      <Card>
        {branches.error && <Alert variant="error" className="m-3">{errorMessage(i18n, branches.error)}</Alert>}
        {!branches.data ? (
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('fields.name')}</TableHead>
                <TableHead>{t('fields.code')}</TableHead>
                <TableHead className="hidden md:table-cell">{t('fields.wilaya')}</TableHead>
                <TableHead className="hidden md:table-cell">{t('fields.phone')}</TableHead>
                <TableHead className="hidden sm:table-cell">{t('nav.users')}</TableHead>
                <TableHead>{t('rooms.manage')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                {manage && <TableHead className="w-24"><span className="sr-only">{t('common.actions')}</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches.data.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <span className="font-medium">{b.name}</span>
                    {b.isMain && <Badge variant="accent" className="ms-2">{t('branches.main')}</Badge>}
                    {b.address && <p className="text-xs text-muted-foreground">{[b.address, b.commune].filter(Boolean).join(', ')}</p>}
                  </TableCell>
                  <TableCell className="font-mono text-xs" dir="ltr">{b.code}</TableCell>
                  <TableCell className="hidden md:table-cell">{wilayaName(b.wilayaCode)}</TableCell>
                  <TableCell className="hidden tabular md:table-cell" dir="ltr">{formatPhone(b.phone)}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{t('branches.users', { count: b.userCount })}</TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => setRoomsFor(b)}>
                      <DoorOpen /> {t('rooms.count', { count: roomCount(b.id) })}
                    </Button>
                  </TableCell>
                  <TableCell><Badge variant={b.isActive ? 'success' : 'outline'}>{b.isActive ? t('common.active') : t('common.inactive')}</Badge></TableCell>
                  {manage && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(b)}><Pencil /></Button>
                        {!b.isMain && (
                          <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(b)}><Trash2 /></Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {roomsFor && <RoomsDialog branch={roomsFor} canManage={manage} onClose={() => setRoomsFor(null)} />}
      {editing && <BranchDialog branch={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('branches.deleteConfirm', { name: deleting?.name ?? '' })}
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
    <RequirePermission permission="branches.view">
      <BranchesPage />
    </RequirePermission>
  );
}
