'use client';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { useI18n } from '@/lib/i18n';
import { PatientForm } from '../patient-form';

function NewPatientPage() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('patients.createTitle')} />
      <PatientForm patient={null} onSaved={(p) => router.replace(`/patients/${p.id}`)} onCancel={() => router.push('/patients')} />
    </div>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="patients.create">
      <NewPatientPage />
    </RequirePermission>
  );
}
