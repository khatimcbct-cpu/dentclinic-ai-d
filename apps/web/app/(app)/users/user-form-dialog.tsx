'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserSchema,
  SUPPORTED_LOCALES,
  updateUserSchema,
  type BranchDto,
  type RoleDto,
  type UserDto,
} from '@dentclinic/shared';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Label,
  NativeSelect,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { api } from '@/lib/api';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useRoleLabel } from '@/lib/labels';
import { useCurrentUser } from '@/lib/session';

type FormInput = z.input<typeof createUserSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserDto | null;
  roles: RoleDto[];
  branches: BranchDto[];
}

function CheckboxList({ items, value, onChange, disabledIds = [] }: { items: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; disabledIds?: string[] }) {
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      {items.map((item) => (
        <label key={item.id} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox
            checked={value.includes(item.id)}
            disabled={disabledIds.includes(item.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, item.id] : value.filter((v) => v !== item.id))}
          />
          {item.label}
        </label>
      ))}
    </div>
  );
}

export function UserFormDialog({ open, onOpenChange, user, roles, branches }: Props) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const roleLabel = useRoleLabel();
  const queryClient = useQueryClient();
  const editing = Boolean(user);
  const schema = editing ? updateUserSchema : createUserSchema;

  const form = useForm<FormInput, unknown, z.output<typeof createUserSchema>>({
    resolver: zodResolver(schema as typeof createUserSchema),
    values: user
      ? {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone ?? '',
          locale: user.locale,
          roleIds: user.roles.map((r) => r.id),
          allBranches: user.allBranches,
          branchIds: user.branches.map((b) => b.id),
          password: '',
        }
      : {
          firstName: '',
          lastName: '',
          email: '',
          phone: '',
          locale: i18n.locale,
          roleIds: [],
          allBranches: false,
          branchIds: branches.length === 1 ? [branches[0]!.id] : [],
          password: '',
          mustChangePassword: true,
        },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  const allBranches = form.watch('allBranches');

  const mutation = useMutation({
    mutationFn: (values: z.output<typeof createUserSchema>) => {
      if (user) {
        const { password: _p, mustChangePassword: _m, ...rest } = values;
        return api<UserDto>(`/users/${user.id}`, { method: 'PUT', body: rest });
      }
      return api<UserDto>('/users', { method: 'POST', body: values });
    },
    onSuccess: async () => {
      toast.success(t(editing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      onOpenChange(false);
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });

  // Only a Super Administrator may hand out the Super Administrator role.
  const superAdminRoleIds = me.isSuperAdmin ? [] : roles.filter((r) => r.key === 'SUPER_ADMIN').map((r) => r.id);
  const isSelf = user?.id === me.id;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(editing ? 'users.editTitle' : 'users.createTitle')}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('fields.firstName')} error={err(errors.firstName?.message)}>
              <Input autoComplete="off" {...form.register('firstName')} />
            </FormField>
            <FormField label={t('fields.lastName')} error={err(errors.lastName?.message)}>
              <Input autoComplete="off" {...form.register('lastName')} />
            </FormField>
            <FormField label={t('fields.email')} error={err(errors.email?.message)}>
              <Input type="email" dir="ltr" autoComplete="off" {...form.register('email')} />
            </FormField>
            <FormField label={t('fields.phone')} optionalLabel={t('common.optional')} error={err(errors.phone?.message)}>
              <Input type="tel" dir="ltr" placeholder="0550 12 34 56" {...form.register('phone')} />
            </FormField>
            <FormField label={t('fields.language')} error={err(errors.locale?.message)}>
              <NativeSelect {...form.register('locale')}>
                {SUPPORTED_LOCALES.map((l) => (
                  <option key={l} value={l}>{t(`languages.${l}`)}</option>
                ))}
              </NativeSelect>
            </FormField>
            {!editing && (
              <FormField label={t('users.temporaryPassword')} hint={t('auth.passwordHint')} error={err(errors.password?.message)}>
                <Input type="password" dir="ltr" autoComplete="new-password" {...form.register('password')} />
              </FormField>
            )}
          </div>
          {!editing && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox {...form.register('mustChangePassword')} />
              {t('users.mustChangePassword')}
            </label>
          )}

          <div className="grid gap-1.5">
            <Label>{t('fields.roles')}</Label>
            <Controller
              control={form.control}
              name="roleIds"
              render={({ field }) => (
                <fieldset disabled={isSelf}>
                  <CheckboxList
                    items={roles.map((r) => ({ id: r.id, label: roleLabel(r) }))}
                    value={field.value ?? []}
                    onChange={field.onChange}
                    disabledIds={superAdminRoleIds}
                  />
                </fieldset>
              )}
            />
            {!me.isSuperAdmin && <p className="text-xs text-muted-foreground">{t('users.superAdminNote')}</p>}
            {errors.roleIds && <p role="alert" className="text-xs font-medium text-destructive">{err(errors.roleIds.message)}</p>}
          </div>

          <div className="grid gap-1.5">
            <Label>{t('fields.branches')}</Label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox disabled={isSelf || !me.allBranches} {...form.register('allBranches')} />
              {t('users.allBranchesAccess')}
            </label>
            {!allBranches && (
              <Controller
                control={form.control}
                name="branchIds"
                render={({ field }) => (
                  <fieldset disabled={isSelf}>
                    <CheckboxList items={branches.map((b) => ({ id: b.id, label: b.name }))} value={field.value ?? []} onChange={field.onChange} />
                  </fieldset>
                )}
              />
            )}
            {errors.branchIds && <p role="alert" className="text-xs font-medium text-destructive">{err(errors.branchIds.message)}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending}>{t(editing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
