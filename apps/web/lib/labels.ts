'use client';
import { SYSTEM_ROLES } from '@dentclinic/shared';
import { useI18n } from './i18n';

/** System roles are displayed in the interface language; custom roles keep their name. */
export function useRoleLabel() {
  const { tDynamic } = useI18n();
  return (role: { key: string | null; name: string }) =>
    role.key && (SYSTEM_ROLES as readonly string[]).includes(role.key) ? tDynamic(`roles.systemNames.${role.key}`) : role.name;
}
