'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type PublicClinicInfo, type SessionUser, type SetupStatus } from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormField, Input } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '@/lib/api';
import { errorMessage, fieldError } from '@/lib/forms';
import { useI18n, writeLocaleCookie } from '@/lib/i18n';
import { SESSION_QUERY_KEY } from '@/lib/session';

/** Only same-site relative paths are accepted as post-login targets (no open redirect). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/dashboard';
}

export function LoginForm() {
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();

  const setup = useQuery({ queryKey: ['setup-status'], queryFn: () => api<SetupStatus>('/setup/status'), retry: false });
  const clinic = useQuery({ queryKey: ['clinic-public'], queryFn: () => api<PublicClinicInfo | null>('/settings/public') });

  useEffect(() => {
    if (setup.data?.setupRequired) router.replace('/setup');
  }, [setup.data, router]);

  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const login = useMutation({
    mutationFn: (values: z.output<typeof loginSchema>) => api<SessionUser>('/auth/login', { method: 'POST', body: values }),
    onSuccess: (user) => {
      queryClient.clear();
      queryClient.setQueryData(SESSION_QUERY_KEY, user);
      writeLocaleCookie(user.locale);
      router.replace(user.mustChangePassword ? '/change-password' : safeNext(params.get('next')));
      router.refresh();
    },
    onError: () => form.resetField('password'),
  });

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="gap-2 p-6 pb-2">
        {clinic.data?.name && <p className="text-xs font-medium uppercase tracking-wider text-accent-strong">{clinic.data.name}</p>}
        <CardTitle className="text-2xl">{t('auth.loginTitle')}</CardTitle>
        <CardDescription>{t('auth.loginSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="p-6">
        <form method="post" className="grid gap-4" noValidate onSubmit={form.handleSubmit((v) => login.mutate(v))}>
          {login.error && <Alert variant="error">{errorMessage(i18n, login.error)}</Alert>}
          <FormField label={t('fields.email')} error={fieldError(i18n, form.formState.errors.email?.message)}>
            <Input type="email" autoComplete="username" dir="ltr" autoFocus {...form.register('email')} />
          </FormField>
          <FormField label={t('fields.password')} error={fieldError(i18n, form.formState.errors.password?.message)}>
            <Input type="password" autoComplete="current-password" dir="ltr" {...form.register('password')} />
          </FormField>
          <Button type="submit" size="lg" loading={login.isPending} className="mt-2 w-full">
            {login.isPending ? t('auth.loggingIn') : t('auth.loginButton')}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t('auth.forgotPassword')}</p>
        </form>
      </CardContent>
    </Card>
  );
}
