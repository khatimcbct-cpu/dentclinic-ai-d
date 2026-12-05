'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, SUPPORTED_LOCALES, updateProfileSchema, type SessionInfo, type SessionUser } from '@dentclinic/shared';
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormField, Input, NativeSelect, Skeleton } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ChangePasswordFields, useChangePassword, withConfirmation } from '@/components/change-password-fields';
import { PageHeader } from '@/components/page-header';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n, writeLocaleCookie } from '@/lib/i18n';
import { SESSION_QUERY_KEY, useCurrentUser } from '@/lib/session';

const passwordSchema = withConfirmation(changePasswordSchema);

/** Short, readable device description from a user-agent string. */
function describeAgent(ua: string | null, fallback: string): string {
  if (!ua) return fallback;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(' · ') || fallback;
}

export default function ProfilePage() {
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const me = useCurrentUser();
  const queryClient = useQueryClient();

  const profileForm = useForm<z.input<typeof updateProfileSchema>, unknown, z.output<typeof updateProfileSchema>>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { firstName: me.firstName, lastName: me.lastName, locale: me.locale },
  });
  const profile = useMutation({
    mutationFn: (v: z.output<typeof updateProfileSchema>) => api<SessionUser>('/auth/profile', { method: 'PATCH', body: v }),
    onSuccess: (user) => {
      queryClient.setQueryData(SESSION_QUERY_KEY, user);
      profileForm.reset({ firstName: user.firstName, lastName: user.lastName, locale: user.locale });
      toast.success(t('common.savedSuccessfully'));
      if (user.locale !== i18n.locale) {
        writeLocaleCookie(user.locale);
        router.refresh();
      }
    },
    onError: (e) => applyServerErrors(e, profileForm.setError),
  });

  const pwForm = useForm<z.input<typeof passwordSchema>, unknown, z.output<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const password = useChangePassword(pwForm, async () => {
    toast.success(t('profile.passwordChanged'));
    await queryClient.invalidateQueries({ queryKey: ['sessions'] });
  });

  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionInfo[]>('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id: string) => api<void>(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sessions'] }),
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const pErr = profileForm.formState.errors;

  return (
    <>
      <PageHeader title={t('profile.title')} description={t('profile.subtitle')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t('profile.personal')}</CardTitle></CardHeader>
          <CardContent>
            <form method="post" noValidate className="grid gap-4" onSubmit={profileForm.handleSubmit((v) => profile.mutate(v))}>
              {profile.error && <Alert variant="error">{errorMessage(i18n, profile.error)}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={t('fields.firstName')} error={fieldError(i18n, pErr.firstName?.message)}><Input {...profileForm.register('firstName')} /></FormField>
                <FormField label={t('fields.lastName')} error={fieldError(i18n, pErr.lastName?.message)}><Input {...profileForm.register('lastName')} /></FormField>
              </div>
              <FormField label={t('fields.email')}><Input value={me.email} readOnly disabled dir="ltr" /></FormField>
              <FormField label={t('fields.language')}>
                <NativeSelect {...profileForm.register('locale')}>
                  {SUPPORTED_LOCALES.map((l) => <option key={l} value={l}>{t(`languages.${l}`)}</option>)}
                </NativeSelect>
              </FormField>
              <div className="flex justify-end">
                <Button type="submit" loading={profile.isPending} disabled={!profileForm.formState.isDirty}>{t('common.save')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('profile.changePassword')}</CardTitle></CardHeader>
          <CardContent>
            <form method="post" noValidate className="grid gap-4" onSubmit={pwForm.handleSubmit((v) => password.mutate(v))}>
              {password.error && <Alert variant="error">{errorMessage(i18n, password.error)}</Alert>}
              <ChangePasswordFields form={pwForm} />
              <div className="flex justify-end">
                <Button type="submit" loading={password.isPending}>{t('auth.changePasswordButton')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('profile.sessions')}</CardTitle>
            <CardDescription>{t('profile.sessionsHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            {!sessions.data ? (
              <Skeleton className="h-16" />
            ) : (
              <ul className="divide-y rounded-md border">
                {sessions.data.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 p-3">
                    <Monitor className="size-5 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {describeAgent(s.userAgent, t('profile.unknownDevice'))}
                        {s.current && <Badge variant="success" className="ms-2">{t('profile.currentSession')}</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <span dir="ltr">{s.ipAddress ?? '—'}</span> · {t('profile.lastSeen', { date: formatDateTime(s.lastSeenAt) })}
                      </p>
                    </div>
                    {!s.current && (
                      <Button size="sm" variant="outline" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>
                        {t('profile.revoke')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
