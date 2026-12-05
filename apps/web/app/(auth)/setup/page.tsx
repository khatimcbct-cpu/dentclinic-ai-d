import { Suspense } from 'react';
import { SetupWizard } from './setup-wizard';

export default function SetupPage() {
  return (
    <Suspense>
      <SetupWizard />
    </Suspense>
  );
}
