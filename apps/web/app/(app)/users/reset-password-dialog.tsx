'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetUserPasswordSchema, type UserDto } from '@dentclinic/shared';
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '@dentclinic/ui';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { api } from '@/lib/api';
import { errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

export function ResetPasswordDialog({ user, onClose }: { user: UserDto | null; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const form = useForm<z.input<typeof resetUserPasswordSchema>, unknown, z.output<typeof resetUserPasswordSchema>>({
    resolver: zodResolver(resetUserPasswordSchema),
    defaultValues: { newPassword: '', mustChangePassword: true },
  });
  const mutation = useMutation({
    mutationFn: (v: z.output<typeof resetUserPasswordSchema>) => api<void>(`/users/${user!.id}/reset-password`, { method: 'POST', body: v }),
    onSuccess: () => {
      toast.success(t('users.resetPasswordDone'));
      form.reset();
      onClose();
    },
  });
  return (
    <Dialog open={Boolean(user)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('users.resetPasswordTitle', { name: user ? `${user.firstName} ${user.lastName}` : '' })}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <FormField label={t('users.temporaryPassword')} hint={t('auth.passwordHint')} error={fieldError(i18n, form.formState.errors.newPassword?.message)}>
            <Input type="password" dir="ltr" autoComplete="new-password" {...form.register('newPassword')} />
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox {...form.register('mustChangePassword')} />
            {t('users.mustChangePassword')}
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending}>{t('users.resetPassword')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
