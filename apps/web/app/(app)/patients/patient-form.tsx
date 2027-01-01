'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  INSURANCE_TYPES,
  PATIENT_SOURCES,
  SEXES,
  SUPPORTED_LOCALES,
  patientSchema,
  type PatientDto,
  type PatientSummaryDto,
} from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Checkbox, FormField, Input, NativeSelect, Textarea } from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { WilayaSelect } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatDate, formatPhone } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useBranches } from '@/lib/scheduling';

type FormInput = z.input<typeof patientSchema>;
type FormOutput = z.output<typeof patientSchema>;

function toFormValues(p: PatientDto | null, locale: 'fr' | 'ar' | 'en'): FormInput {
  return {
    firstName: p?.firstName ?? '',
    lastName: p?.lastName ?? '',
    firstNameAr: p?.firstNameAr ?? '',
    lastNameAr: p?.lastNameAr ?? '',
    sex: p?.sex ?? ('' as unknown as 'MALE'),
    dateOfBirth: p?.dateOfBirth ?? '',
    phone: p?.phone ?? '',
    phoneSecondary: p?.phoneSecondary ?? '',
    email: p?.email ?? '',
    wilayaCode: p?.wilayaCode ? String(p.wilayaCode) : '',
    commune: p?.commune ?? '',
    address: p?.address ?? '',
    preferredLocale: p?.preferredLocale ?? locale,
    insuranceType: p?.insuranceType ?? 'NONE',
    insuranceNumber: p?.insuranceNumber ?? '',
    guardianName: p?.guardianName ?? '',
    guardianPhone: p?.guardianPhone ?? '',
    source: p?.source ?? '',
    referredBy: p?.referredBy ?? '',
    notes: p?.notes ?? '',
    primaryBranchId: p?.primaryBranchId ?? '',
    smsConsent: Boolean(p?.smsConsentAt),
    whatsappConsent: Boolean(p?.whatsappConsentAt),
    marketingConsent: Boolean(p?.marketingConsentAt),
    privacyNoticeAcknowledged: Boolean(p?.privacyNoticeAt),
  } as FormInput;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">{children}</CardContent>
    </Card>
  );
}

/**
 * Patient create/edit form. On creation, likely duplicates (same phone, or same name
 * and date of birth) are shown first and the user decides whether to continue.
 */
export function PatientForm({ patient, onSaved, onCancel }: { patient: PatientDto | null; onSaved: (p: PatientDto) => void; onCancel: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const branches = useBranches();
  const [duplicates, setDuplicates] = useState<PatientSummaryDto[] | null>(null);
  const [pending, setPending] = useState<FormOutput | null>(null);

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(patientSchema),
    defaultValues: toFormValues(patient, i18n.locale),
  });
  const { errors } = form.formState;
  // Any edit after the duplicate warning invalidates it: the next submit checks again.
  useEffect(() => {
    const sub = form.watch(() => setDuplicates(null));
    return () => sub.unsubscribe();
  }, [form]);
  const err = (m?: string) => fieldError(i18n, m);

  const save = useMutation({
    mutationFn: (values: FormOutput) =>
      patient ? api<PatientDto>(`/patients/${patient.id}`, { method: 'PUT', body: values }) : api<PatientDto>('/patients', { method: 'POST', body: values }),
    onSuccess: async (p) => {
      toast.success(t(patient ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      queryClient.setQueryData(['patient', p.id], p);
      await queryClient.invalidateQueries({ queryKey: ['patients'] });
      onSaved(p);
    },
    onError: (e) => {
      setDuplicates(null);
      applyServerErrors(e, form.setError);
    },
  });

  const checkDuplicates = useMutation({
    mutationFn: (v: FormOutput) =>
      api<PatientSummaryDto[]>('/patients/duplicates', {
        query: { phone: v.phone ?? v.guardianPhone ?? undefined, firstName: v.firstName, lastName: v.lastName, dateOfBirth: v.dateOfBirth ?? undefined },
      }),
    onSuccess: (found, v) => {
      if (found.length) {
        setDuplicates(found);
        setPending(v);
      } else save.mutate(v);
    },
  });

  const onSubmit = (v: FormOutput) => (patient ? save.mutate(v) : checkDuplicates.mutate(v));
  const consentDate = (iso: string | null | undefined) => (iso ? t('patients.consentSince', { date: formatDate(iso) }) : null);

  return (
    <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)}>
      {(save.error || checkDuplicates.error) && <Alert variant="error">{errorMessage(i18n, save.error ?? checkDuplicates.error)}</Alert>}

      <Section title={t('patients.identity')}>
        <FormField label={t('fields.lastName')} error={err(errors.lastName?.message)}>
          <Input autoComplete="off" {...form.register('lastName')} />
        </FormField>
        <FormField label={t('fields.firstName')} error={err(errors.firstName?.message)}>
          <Input autoComplete="off" {...form.register('firstName')} />
        </FormField>
        <FormField label={t('patients.lastNameAr')} optionalLabel={t('common.optional')} error={err(errors.lastNameAr?.message)}>
          <Input dir="rtl" lang="ar" autoComplete="off" {...form.register('lastNameAr')} />
        </FormField>
        <FormField label={t('patients.firstNameAr')} optionalLabel={t('common.optional')} error={err(errors.firstNameAr?.message)}>
          <Input dir="rtl" lang="ar" autoComplete="off" {...form.register('firstNameAr')} />
        </FormField>
        <FormField label={t('patients.sex')} error={err(errors.sex?.message)}>
          <NativeSelect {...form.register('sex')}>
            <option value="">{t('fields.selectPlaceholder')}</option>
            {SEXES.map((s) => <option key={s} value={s}>{t(`sexes.${s}`)}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label={t('patients.dateOfBirth')} optionalLabel={t('common.optional')} error={err(errors.dateOfBirth?.message)}>
          <Input type="date" dir="ltr" {...form.register('dateOfBirth')} />
        </FormField>
      </Section>

      <Section title={t('patients.contact')}>
        <FormField label={t('fields.phone')} hint={t('patients.guardianHint')} error={err(errors.phone?.message)}>
          <Input type="tel" dir="ltr" placeholder="0550 12 34 56" {...form.register('phone')} />
        </FormField>
        <FormField label={t('patients.phoneSecondary')} optionalLabel={t('common.optional')} error={err(errors.phoneSecondary?.message)}>
          <Input type="tel" dir="ltr" {...form.register('phoneSecondary')} />
        </FormField>
        <FormField label={t('patients.guardianName')} optionalLabel={t('common.optional')} error={err(errors.guardianName?.message)}>
          <Input autoComplete="off" {...form.register('guardianName')} />
        </FormField>
        <FormField label={t('patients.guardianPhone')} optionalLabel={t('common.optional')} error={err(errors.guardianPhone?.message)}>
          <Input type="tel" dir="ltr" {...form.register('guardianPhone')} />
        </FormField>
        <FormField label={t('fields.email')} optionalLabel={t('common.optional')} error={err(errors.email?.message)}>
          <Input type="email" dir="ltr" autoComplete="off" {...form.register('email')} />
        </FormField>
        <FormField label={t('patients.preferredLocale')} error={err(errors.preferredLocale?.message)}>
          <NativeSelect {...form.register('preferredLocale')}>
            {SUPPORTED_LOCALES.map((l) => <option key={l} value={l}>{t(`languages.${l}`)}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label={t('fields.wilaya')} optionalLabel={t('common.optional')} error={err(errors.wilayaCode?.message)}>
          <WilayaSelect {...form.register('wilayaCode')} />
        </FormField>
        <FormField label={t('fields.commune')} optionalLabel={t('common.optional')} error={err(errors.commune?.message)}>
          <Input {...form.register('commune')} />
        </FormField>
        <FormField label={t('fields.address')} optionalLabel={t('common.optional')} error={err(errors.address?.message)} className="sm:col-span-2">
          <Input {...form.register('address')} />
        </FormField>
      </Section>

      <Section title={t('patients.coverage')}>
        <FormField label={t('patients.insuranceType')} error={err(errors.insuranceType?.message)}>
          <NativeSelect {...form.register('insuranceType')}>
            {INSURANCE_TYPES.map((x) => <option key={x} value={x}>{t(`insurance.${x}`)}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label={t('patients.insuranceNumber')} optionalLabel={t('common.optional')} error={err(errors.insuranceNumber?.message)}>
          <Input dir="ltr" {...form.register('insuranceNumber')} />
        </FormField>
      </Section>

      <Section title={t('patients.crm')}>
        <FormField label={t('patients.source')} optionalLabel={t('common.optional')} error={err(errors.source?.message)}>
          <NativeSelect {...form.register('source')}>
            <option value="">{t('fields.selectPlaceholder')}</option>
            {PATIENT_SOURCES.map((x) => <option key={x} value={x}>{t(`patientSources.${x}`)}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label={t('patients.referredBy')} optionalLabel={t('common.optional')} error={err(errors.referredBy?.message)}>
          <Input {...form.register('referredBy')} />
        </FormField>
        {branches.data && branches.data.length > 1 && (
          <FormField label={t('patients.primaryBranch')} optionalLabel={t('common.optional')} error={err(errors.primaryBranchId?.message)}>
            <NativeSelect {...form.register('primaryBranchId')}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {branches.data.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          </FormField>
        )}
        <FormField label={t('patients.notes')} optionalLabel={t('common.optional')} hint={t('patients.notesHint')} error={err(errors.notes?.message)} className="sm:col-span-2">
          <Textarea rows={3} {...form.register('notes')} />
        </FormField>
      </Section>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>{t('patients.consents')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {(
            [
              ['privacyNoticeAcknowledged', 'patients.privacyNotice', patient?.privacyNoticeAt],
              ['smsConsent', 'patients.smsConsent', patient?.smsConsentAt],
              ['whatsappConsent', 'patients.whatsappConsent', patient?.whatsappConsentAt],
              ['marketingConsent', 'patients.marketingConsent', patient?.marketingConsentAt],
            ] as const
          ).map(([name, label, since]) => (
            <label key={name} className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" {...form.register(name)} />
              <span>
                {t(label)}
                {consentDate(since) && <span className="ms-1 text-xs text-muted-foreground">({consentDate(since)})</span>}
              </span>
            </label>
          ))}
          {form.formState.errors.marketingConsent?.message && (
            <p className="text-sm text-destructive" role="alert">{fieldError(i18n, form.formState.errors.marketingConsent.message)}</p>
          )}
        </CardContent>
      </Card>

      {duplicates && pending && (
        <Alert variant="error">
          <p className="font-medium">{t('patients.duplicatesTitle')}</p>
          <p className="mb-2 text-foreground">{t('patients.duplicatesHint')}</p>
          <ul className="mb-3 grid gap-1 text-foreground">
            {duplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-2">
                <Link href={`/patients/${d.id}`} className="font-medium underline">{d.lastName} {d.firstName}</Link>
                <span dir="ltr" className="text-xs text-muted-foreground">{d.fileNumber}</span>
                <span dir="ltr" className="text-xs text-muted-foreground">{formatPhone(d.phone)}</span>
                {d.dateOfBirth && <span className="text-xs text-muted-foreground">{formatDate(`${d.dateOfBirth}T12:00:00Z`)}</span>}
              </li>
            ))}
          </ul>
          <Button size="sm" variant="destructive" loading={save.isPending} onClick={() => save.mutate(pending)}>
            {t('patients.createAnyway')}
          </Button>
        </Alert>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" loading={save.isPending || checkDuplicates.isPending}>
          {t(patient ? 'common.save' : 'common.create')}
        </Button>
      </div>
    </form>
  );
}
