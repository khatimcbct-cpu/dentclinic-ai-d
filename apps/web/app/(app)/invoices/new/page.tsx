'use client';
import type { AppointmentDto, PatientDto } from '@dentclinic/shared';
import { Skeleton } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { InvoiceEditor } from '@/components/finance/invoice-editor';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

/** New invoice, optionally prefilled from a patient file (?patientId=) or an appointment (?appointmentId=). */
function NewInvoice() {
  const { t } = useI18n();
  const router = useRouter();
  const me = useCurrentUser();
  const params = useSearchParams();
  const appointmentId = params.get('appointmentId');
  const appointment = useQuery({
    queryKey: ['appointment', appointmentId],
    queryFn: () => api<AppointmentDto>(`/appointments/${appointmentId}`),
    enabled: Boolean(appointmentId) && can(me, 'appointments.view'),
  });
  const patientId = params.get('patientId') ?? appointment.data?.patient.id ?? null;
  const patient = useQuery({
    queryKey: ['patient', patientId],
    queryFn: () => api<PatientDto>(`/patients/${patientId}`),
    enabled: Boolean(patientId) && can(me, 'patients.view'),
  });
  const loading = (appointmentId && appointment.isLoading) || (patientId && patient.isLoading);

  return (
    <>
      <PageHeader title={t('invoices.new')} description={t('invoices.newHint')} />
      {loading ? (
        <Skeleton className="h-96" />
      ) : (
        <InvoiceEditor
          defaults={{
            patient: patient.data ?? null,
            branchId: appointment.data?.branchId,
            practitionerId: appointment.data?.practitioner.id,
            appointmentId: appointment.data?.id ?? null,
          }}
          onSaved={(inv) => router.replace(`/invoices/${inv.id}`)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.invoice">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <NewInvoice />
      </Suspense>
    </RequirePermission>
  );
}
