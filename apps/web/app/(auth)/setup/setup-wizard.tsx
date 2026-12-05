'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { setupSchema, type SessionUser, type SetupStatus } from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn, FormField, Input } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { WilayaSelect } from '@/components/wilaya-select';
import { api, ApiError } from '@/lib/api';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n, writeLocaleCookie } from '@/lib/i18n';
import { SESSION_QUERY_KEY } from '@/lib/session';

const schema = setupSchema
  .extend({ confirmPassword: z.string() })
  .refine((v) => v.admin.password === v.confirmPassword, { message: 'errors.passwordMismatch', path: ['confirmPassword'] });
type Input = z.input<typeof schema>;
type Output = z.output<typeof schema>;

const STEPS: { key: 'stepToken' | 'stepClinic' | 'stepAdmin'; fields: FieldPath<Input>[] }[] = [
  { key: 'stepToken', fields: ['setupToken'] },
  { key: 'stepClinic', fields: ['clinic.name', 'clinic.phone', 'clinic.email', 'clinic.wilayaCode', 'clinic.commune', 'clinic.address'] },
  { key: 'stepAdmin', fields: ['admin.firstName', 'admin.lastName', 'admin.email', 'admin.password', 'confirmPassword'] },
];

export function SetupWizard() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);

  const status = useQuery({ queryKey: ['setup-status'], queryFn: () => api<SetupStatus>('/setup/status'), retry: false });

  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      setupToken: params.get('token') ?? '',
      locale,
      clinic: { name: '', phone: '', email: '', wilayaCode: '', commune: '', address: '' },
      admin: { firstName: '', lastName: '', email: '', password: '' },
      confirmPassword: '',
    },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);

  const mutation = useMutation({
    mutationFn: ({ confirmPassword: _c, ...values }: Output) => api<SessionUser>('/setup', { method: 'POST', body: { ...values, locale } }),
    onSuccess: (user) => {
      queryClient.setQueryData(SESSION_QUERY_KEY, user);
      writeLocaleCookie(user.locale);
      toast.success(t('setup.done'));
      router.replace('/dashboard');
      router.refresh();
    },
    onError: (e) => {
      applyServerErrors(e, form.setError);
      if (e instanceof ApiError && e.code === 'errors.invalidSetupToken') {
        setStep(0);
        form.setError('setupToken', { type: 'server', message: e.code });
      }
    },
  });

  async function next() {
    if (await form.trigger(STEPS[step]!.fields)) setStep((s) => s + 1);
  }

  if (status.data && !status.data.setupRequired) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader className="p-6">
          <CardTitle>{t('setup.alreadyDone')}</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <Button asChild className="w-full">
            <Link href="/login">{t('setup.goToLogin')}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader className="gap-2 p-6 pb-2">
        <CardTitle className="text-2xl">{t('setup.title')}</CardTitle>
        <CardDescription>{t('setup.subtitle')}</CardDescription>
        <ol className="mt-4 grid grid-cols-3 gap-2" aria-label={t('setup.title')}>
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex flex-col gap-2" aria-current={i === step ? 'step' : undefined}>
              <span className={cn('h-1 rounded-full', i <= step ? 'bg-primary' : 'bg-muted')} />
              <span className={cn('flex items-center gap-1.5 text-xs font-medium', i === step ? 'text-foreground' : 'text-muted-foreground')}>
                {i < step ? <Check className="size-3.5 text-success" aria-hidden /> : <span className="tabular">{i + 1}.</span>}
                {t(`setup.${s.key}`)}
              </span>
            </li>
          ))}
        </ol>
      </CardHeader>
      <CardContent className="p-6">
        <form
          method="post"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && step < STEPS.length - 1 && (e.target as HTMLElement).tagName === 'INPUT') {
              e.preventDefault();
              void next();
            }
          }}
        >
          {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}

          {step === 0 && (
            <FormField label={t('setup.tokenLabel')} hint={t('setup.tokenHelp')} error={err(errors.setupToken?.message)}>
              <Input autoComplete="off" spellCheck={false} dir="ltr" className="font-mono" autoFocus {...form.register('setupToken')} />
            </FormField>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField className="sm:col-span-2" label={t('setup.clinicName')} error={err(errors.clinic?.name?.message)}>
                <Input autoFocus {...form.register('clinic.name')} />
              </FormField>
              <FormField label={t('fields.phone')} optionalLabel={t('common.optional')} error={err(errors.clinic?.phone?.message)}>
                <Input type="tel" dir="ltr" placeholder="0550 12 34 56" {...form.register('clinic.phone')} />
              </FormField>
              <FormField label={t('fields.email')} optionalLabel={t('common.optional')} error={err(errors.clinic?.email?.message)}>
                <Input type="email" dir="ltr" {...form.register('clinic.email')} />
              </FormField>
              <FormField label={t('fields.wilaya')} optionalLabel={t('common.optional')} error={err(errors.clinic?.wilayaCode?.message)}>
                <WilayaSelect {...form.register('clinic.wilayaCode')} />
              </FormField>
              <FormField label={t('fields.commune')} optionalLabel={t('common.optional')} error={err(errors.clinic?.commune?.message)}>
                <Input {...form.register('clinic.commune')} />
              </FormField>
              <FormField className="sm:col-span-2" label={t('fields.address')} optionalLabel={t('common.optional')} error={err(errors.clinic?.address?.message)}>
                <Input {...form.register('clinic.address')} />
              </FormField>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <p className="text-sm font-medium sm:col-span-2">{t('setup.adminSection')}</p>
              <FormField label={t('fields.firstName')} error={err(errors.admin?.firstName?.message)}>
                <Input autoComplete="given-name" autoFocus {...form.register('admin.firstName')} />
              </FormField>
              <FormField label={t('fields.lastName')} error={err(errors.admin?.lastName?.message)}>
                <Input autoComplete="family-name" {...form.register('admin.lastName')} />
              </FormField>
              <FormField className="sm:col-span-2" label={t('fields.email')} error={err(errors.admin?.email?.message)}>
                <Input type="email" autoComplete="username" dir="ltr" {...form.register('admin.email')} />
              </FormField>
              <FormField label={t('fields.password')} hint={t('auth.passwordHint')} error={err(errors.admin?.password?.message)}>
                <Input type="password" autoComplete="new-password" dir="ltr" {...form.register('admin.password')} />
              </FormField>
              <FormField label={t('fields.confirmPassword')} error={err(errors.confirmPassword?.message)}>
                <Input type="password" autoComplete="new-password" dir="ltr" {...form.register('confirmPassword')} />
              </FormField>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-2">
            <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || mutation.isPending}>
              {t('common.back')}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => void next()}>{t('common.next')}</Button>
            ) : (
              <Button type="submit" variant="default" loading={mutation.isPending}>
                {mutation.isPending ? t('setup.finishing') : t('setup.finish')}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
