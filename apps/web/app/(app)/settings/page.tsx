'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { clinicSettingsSchema, DEFAULT_DATE_FORMAT, SUPPORTED_LOCALES, WEEKDAYS, type ClinicSettingsDto } from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, FormField, Input, NativeSelect, Skeleton } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { WilayaSelect } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

type FormInput = z.input<typeof clinicSettingsSchema>;
type FormOutput = z.output<typeof clinicSettingsSchema>;

function toForm(s: ClinicSettingsDto): FormInput {
  return {
    name: s.name,
    legalName: s.legalName ?? '',
    phone: s.phone ?? '',
    email: s.email ?? '',
    website: s.website ?? '',
    wilayaCode: s.wilayaCode ? String(s.wilayaCode) : '',
    commune: s.commune ?? '',
    address: s.address ?? '',
    nif: s.nif ?? '',
    nis: s.nis ?? '',
    rc: s.rc ?? '',
    articleImposition: s.articleImposition ?? '',
    defaultLocale: s.defaultLocale,
    timezone: s.timezone,
    currency: s.currency,
    defaultAppointmentMinutes: s.defaultAppointmentMinutes,
    workingHours: s.workingHours,
    sessionIdleMinutes: s.sessionIdleMinutes,
  };
}

function SettingsForm({ settings, readOnly }: { settings: ClinicSettingsDto; readOnly: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const form = useForm<FormInput, unknown, FormOutput>({ resolver: zodResolver(clinicSettingsSchema), defaultValues: toForm(settings) });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  const mutation = useMutation({
    mutationFn: (v: FormOutput) => api<ClinicSettingsDto>('/settings', { method: 'PUT', body: v }),
    onSuccess: (data) => {
      queryClient.setQueryData(['settings'], data);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      form.reset(toForm(data));
      toast.success(t('common.savedSuccessfully'));
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  const hours = form.watch('workingHours');

  return (
    <form method="post" noValidate onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
      <fieldset disabled={readOnly || mutation.isPending} className="grid gap-6">
        {mutation.error && <Alert variant="error">{errorMessage(i18n, mutation.error)}</Alert>}

        <Card>
          <CardHeader><CardTitle>{t('settings.general')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('setup.clinicName')} error={err(errors.name?.message)}><Input {...form.register('name')} /></FormField>
            <FormField label={t('settings.legalName')} optionalLabel={t('common.optional')} error={err(errors.legalName?.message)}><Input {...form.register('legalName')} /></FormField>
            <FormField label={t('fields.phone')} optionalLabel={t('common.optional')} error={err(errors.phone?.message)}><Input type="tel" dir="ltr" {...form.register('phone')} /></FormField>
            <FormField label={t('fields.email')} optionalLabel={t('common.optional')} error={err(errors.email?.message)}><Input type="email" dir="ltr" {...form.register('email')} /></FormField>
            <FormField label={t('fields.website')} optionalLabel={t('common.optional')} error={err(errors.website?.message)}><Input dir="ltr" {...form.register('website')} /></FormField>
            <FormField label={t('fields.wilaya')} optionalLabel={t('common.optional')} error={err(errors.wilayaCode?.message)}><WilayaSelect {...form.register('wilayaCode')} /></FormField>
            <FormField label={t('fields.commune')} optionalLabel={t('common.optional')} error={err(errors.commune?.message)}><Input {...form.register('commune')} /></FormField>
            <FormField label={t('fields.address')} optionalLabel={t('common.optional')} error={err(errors.address?.message)}><Input {...form.register('address')} /></FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('settings.legal')}</CardTitle>
            <CardDescription>{t('settings.legalHint')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label={t('settings.nif')} optionalLabel={t('common.optional')} error={err(errors.nif?.message)}><Input dir="ltr" {...form.register('nif')} /></FormField>
            <FormField label={t('settings.nis')} optionalLabel={t('common.optional')} error={err(errors.nis?.message)}><Input dir="ltr" {...form.register('nis')} /></FormField>
            <FormField label={t('settings.rc')} optionalLabel={t('common.optional')} error={err(errors.rc?.message)}><Input dir="ltr" {...form.register('rc')} /></FormField>
            <FormField label={t('settings.articleImposition')} optionalLabel={t('common.optional')} error={err(errors.articleImposition?.message)}><Input dir="ltr" {...form.register('articleImposition')} /></FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('settings.localization')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label={t('settings.defaultLocale')} error={err(errors.defaultLocale?.message)}>
              <NativeSelect {...form.register('defaultLocale')}>
                {SUPPORTED_LOCALES.map((l) => <option key={l} value={l}>{t(`languages.${l}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('settings.timezone')}><Input value={settings.timezone} readOnly disabled dir="ltr" /></FormField>
            <FormField label={t('settings.currency')}><Input value="DZD (DA)" readOnly disabled dir="ltr" /></FormField>
            <FormField label={t('settings.dateFormat')}><Input value={DEFAULT_DATE_FORMAT} readOnly disabled dir="ltr" /></FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('settings.schedule')}</CardTitle></CardHeader>
          <CardContent className="grid gap-5">
            <FormField className="max-w-xs" label={t('settings.defaultAppointmentMinutes')} error={err(errors.defaultAppointmentMinutes?.message)}>
              <Input type="number" min={5} max={480} step={5} {...form.register('defaultAppointmentMinutes')} />
            </FormField>
            <div>
              <p className="mb-2 text-sm font-medium">{t('settings.workingHours')}</p>
              <div className="divide-y rounded-md border">
                {WEEKDAYS.map((d) => {
                  const dayErr = errors.workingHours?.[d];
                  return (
                    <div key={d} className="flex flex-wrap items-center gap-3 p-3">
                      <label className="flex w-36 items-center gap-2 text-sm font-medium">
                        <Checkbox {...form.register(`workingHours.${d}.open`)} />
                        {t(`settings.weekdays.${d}`)}
                      </label>
                      {hours?.[d]?.open ? (
                        <div className="flex items-center gap-2">
                          <Input type="time" className="h-9 w-32" aria-label={`${t(`settings.weekdays.${d}`)} — ${t('settings.start')}`} dir="ltr" {...form.register(`workingHours.${d}.start`)} />
                          <span aria-hidden>–</span>
                          <Input type="time" className="h-9 w-32" aria-label={`${t(`settings.weekdays.${d}`)} — ${t('settings.end')}`} dir="ltr" {...form.register(`workingHours.${d}.end`)} />
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">{t('settings.closed')}</span>
                      )}
                      {(dayErr?.end?.message || dayErr?.start?.message) && (
                        <p role="alert" className="w-full text-xs font-medium text-destructive">{err(dayErr?.end?.message ?? dayErr?.start?.message)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('settings.security')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('settings.sessionIdleMinutes')} error={err(errors.sessionIdleMinutes?.message)}>
              <Input type="number" min={5} max={720} {...form.register('sessionIdleMinutes')} />
            </FormField>
            <FormField label={t('settings.installationId')}>
              <Input value={settings.installationId} readOnly disabled dir="ltr" className="font-mono text-xs" />
            </FormField>
          </CardContent>
        </Card>

        {!readOnly && (
          <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 border-t bg-background/95 px-1 py-3 backdrop-blur">
            <Button variant="outline" disabled={!form.formState.isDirty} onClick={() => form.reset(toForm(settings))}>{t('common.cancel')}</Button>
            <Button type="submit" loading={mutation.isPending} disabled={!form.formState.isDirty}>{t('common.save')}</Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

function SettingsPage() {
  const i18n = useI18n();
  const me = useCurrentUser();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<ClinicSettingsDto>('/settings') });
  return (
    <>
      <PageHeader title={i18n.t('settings.title')} description={i18n.t('settings.subtitle')} />
      {settings.error && <Alert variant="error">{errorMessage(i18n, settings.error)}</Alert>}
      {settings.data ? <SettingsForm settings={settings.data} readOnly={!can(me, 'settings.update')} /> : !settings.error && <Skeleton className="h-96" />}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="settings.view">
      <SettingsPage />
    </RequirePermission>
  );
}
