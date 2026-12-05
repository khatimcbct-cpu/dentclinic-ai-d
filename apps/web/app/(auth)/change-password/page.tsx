'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema } from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@dentclinic/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ChangePasswordFields, useChangePassword, withConfirmation } from '@/components/change-password-fields';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { SESSION_QUERY_KEY, useSession } from '@/lib/session';

const schema = withConfirmation(changePasswordSchema);

export default function ChangePasswordPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  useEffect(() => {
    if (session.data && !session.data.mustChangePassword) router.replace('/dashboard');
  }, [session.data, router]);

  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const mutation = useChangePassword(form, async () => {
    await queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
    router.replace('/dashboard');
  });

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="p-6 pb-2">
        <CardTitle className="text-xl">{t('auth.changePasswordTitle')}</CardTitle>
        <CardDescription>{t('auth.changePasswordSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="p-6">
        <form method="post" className="grid gap-4" noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}
          <ChangePasswordFields form={form} />
          <Button type="submit" loading={mutation.isPending} className="mt-2 w-full">
            {t('auth.changePasswordButton')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
