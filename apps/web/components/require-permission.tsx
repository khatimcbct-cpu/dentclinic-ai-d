'use client';
import type { PermissionKey } from '@dentclinic/shared';
import { EmptyState } from '@dentclinic/ui';
import { ShieldAlert } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { can, useSession } from '@/lib/session';

/** Renders children only if the user holds the permissions (the API enforces them regardless). */
export function RequirePermission({ permission, children }: { permission: PermissionKey; children: React.ReactNode }) {
  const { t } = useI18n();
  const { data } = useSession();
  if (!can(data, permission)) return <EmptyState icon={ShieldAlert} title={t('errors.forbidden')} />;
  return <>{children}</>;
}
