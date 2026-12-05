'use client';
import { FormField, Input } from '@dentclinic/ui';
import { useMutation } from '@tanstack/react-query';
import type { UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { api } from '@/lib/api';
import { applyServerErrors, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

/** Adds a client-side "confirm password" field to a schema that has `newPassword`. */
export function withConfirmation<T extends z.ZodType<{ newPassword: string }>>(schema: T) {
  return z
    .intersection(schema, z.object({ confirmPassword: z.string() }))
    .refine((v) => v.newPassword === v.confirmPassword, { message: 'errors.passwordMismatch', path: ['confirmPassword'] });
}

interface Values {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function useChangePassword(form: UseFormReturn<Values, unknown, Values>, onDone: () => void | Promise<void>) {
  return useMutation({
    mutationFn: ({ currentPassword, newPassword }: Values) =>
      api<void>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
    onSuccess: async () => {
      form.reset();
      await onDone();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
}

export function ChangePasswordFields({ form }: { form: UseFormReturn<Values, unknown, Values> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { errors } = form.formState;
  return (
    <>
      <FormField label={t('fields.currentPassword')} error={fieldError(i18n, errors.currentPassword?.message)}>
        <Input type="password" autoComplete="current-password" dir="ltr" {...form.register('currentPassword')} />
      </FormField>
      <FormField label={t('fields.newPassword')} hint={t('auth.passwordHint')} error={fieldError(i18n, errors.newPassword?.message)}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register('newPassword')} />
      </FormField>
      <FormField label={t('fields.confirmPassword')} error={fieldError(i18n, errors.confirmPassword?.message)}>
        <Input type="password" autoComplete="new-password" dir="ltr" {...form.register('confirmPassword')} />
      </FormField>
    </>
  );
}
