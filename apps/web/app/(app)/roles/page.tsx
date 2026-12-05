'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { createRoleSchema, type PermissionDto, type RoleDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Skeleton,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useRoleLabel } from '@/lib/labels';
import { can, useCurrentUser } from '@/lib/session';

type FormInput = z.input<typeof createRoleSchema>;

function RoleDialog({ role, permissions, onClose }: { role: RoleDto | 'new'; permissions: PermissionDto[]; onClose: () => void }) {
  const i18n = useI18n();
  const { t, tDynamic } = i18n;
  const me = useCurrentUser();
  const roleLabel = useRoleLabel();
  const queryClient = useQueryClient();
  const existing = role === 'new' ? null : role;
  const form = useForm<FormInput, unknown, z.output<typeof createRoleSchema>>({
    resolver: zodResolver(createRoleSchema),
    defaultValues: {
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      permissions: (existing?.permissions ?? []) as FormInput['permissions'],
    },
  });
  const mutation = useMutation({
    mutationFn: (v: z.output<typeof createRoleSchema>) =>
      existing ? api<RoleDto>(`/roles/${existing.id}`, { method: 'PUT', body: v }) : api<RoleDto>('/roles', { method: 'POST', body: v }),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      onClose();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  const modules = [...new Set(permissions.map((p) => p.module))];
  // A non-super-admin cannot grant (or revoke) permissions they do not hold.
  const editable = (key: string) => me.isSuperAdmin || me.permissions.includes(key);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{existing ? t('roles.editTitle') : t('roles.createTitle')}</DialogTitle>
          {existing?.isSystem && <DialogDescription>{roleLabel(existing)}</DialogDescription>}
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          {!existing?.isSystem && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('fields.name')} error={fieldError(i18n, form.formState.errors.name?.message)}>
                <Input {...form.register('name')} />
              </FormField>
              <FormField label={t('fields.description')} optionalLabel={t('common.optional')} error={fieldError(i18n, form.formState.errors.description?.message)}>
                <Input {...form.register('description')} />
              </FormField>
            </div>
          )}
          <Controller
            control={form.control}
            name="permissions"
            render={({ field }) => (
              <div className="grid gap-3">
                <p className="text-sm font-medium">{t('roles.permissions')}</p>
                {modules.map((module) => (
                  <fieldset key={module} className="rounded-md border p-3">
                    <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {tDynamic(`permissionModules.${module}`)}
                    </legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {permissions
                        .filter((p) => p.module === module)
                        .map((p) => (
                          <label key={p.key} className="flex cursor-pointer items-center gap-2 text-sm">
                            <Checkbox
                              checked={field.value.includes(p.key as never)}
                              disabled={!editable(p.key)}
                              onChange={(e) =>
                                field.onChange(e.target.checked ? [...field.value, p.key] : field.value.filter((k) => k !== p.key))
                              }
                            />
                            <span className="flex-1">{tDynamic(`permissions.${p.key}`)}</span>
                            {p.sensitive && <Badge variant="warning">{t('roles.sensitive')}</Badge>}
                          </label>
                        ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            )}
          />
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending}>{t(existing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RolesPage() {
  const i18n = useI18n();
  const { t, tDynamic } = i18n;
  const me = useCurrentUser();
  const roleLabel = useRoleLabel();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<RoleDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RoleDto | null>(null);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleDto[]>('/roles') });
  const permissions = useQuery({ queryKey: ['permissions'], queryFn: () => api<PermissionDto[]>('/permissions'), staleTime: Infinity });
  const manage = can(me, 'roles.manage');

  const remove = useMutation({
    mutationFn: (r: RoleDto) => api<void>(`/roles/${r.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  return (
    <>
      <PageHeader
        title={t('roles.title')}
        description={t('roles.subtitle')}
        actions={manage ? <Button onClick={() => setEditing('new')}><Plus /> {t('roles.add')}</Button> : null}
      />
      {roles.error && <Alert variant="error">{errorMessage(i18n, roles.error)}</Alert>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!roles.data
          ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)
          : roles.data.map((r) => (
              <Card key={r.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{roleLabel(r)}</CardTitle>
                    <Badge variant={r.isSystem ? 'outline' : 'accent'}>{r.isSystem ? t('roles.system') : t('roles.custom')}</Badge>
                  </div>
                  {r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}
                  <p className="text-xs text-muted-foreground">
                    {t('roles.users', { count: r.userCount })} · {r.editable ? t('roles.permissionsCount', { count: r.permissions.length }) : t('roles.allPermissions')}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  {r.editable ? (
                    <ul className="flex flex-wrap gap-1">
                      {r.permissions.slice(0, 6).map((p) => (
                        <li key={p}><Badge variant="default" className="font-normal">{tDynamic(`permissions.${p}`)}</Badge></li>
                      ))}
                      {r.permissions.length > 6 && <li><Badge variant="outline">+{r.permissions.length - 6}</Badge></li>}
                    </ul>
                  ) : (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4" aria-hidden /> {t('roles.locked')}</p>
                  )}
                  {manage && r.editable && permissions.data && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(r)}><Pencil /> {t('common.edit')}</Button>
                      {!r.isSystem && (
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(r)}><Trash2 /> {t('common.delete')}</Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
      </div>
      {editing && permissions.data && <RoleDialog role={editing} permissions={permissions.data} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('roles.deleteConfirm', { name: deleting?.name ?? '' })}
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
    <RequirePermission permission="roles.view">
      <RolesPage />
    </RequirePermission>
  );
}
