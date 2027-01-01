/**
 * Permission catalogue.
 *
 * This is the single source of truth for permission keys. At API start-up the
 * catalogue is synchronised into the `permissions` table; system roles receive
 * their default permissions only when a permission is created for the first
 * time, so later changes made by a clinic administrator are never overwritten.
 *
 * New modules add their permissions here.
 */
export const SYSTEM_ROLES = [
  'SUPER_ADMIN',
  'CLINIC_ADMIN',
  'RECEPTIONIST',
  'DENTIST',
  'ACCOUNTANT',
  'MARKETING_MANAGER',
  'BRANCH_MANAGER',
] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLES)[number];

export interface PermissionDefinition {
  key: string;
  module: string;
  /** Sensitive permissions grant access to health or financial data or security settings. */
  sensitive: boolean;
  defaultRoles: readonly SystemRoleKey[];
}

const define = <const T extends readonly PermissionDefinition[]>(defs: T) => defs;

export const PERMISSION_DEFINITIONS = define([
  // Dashboard
  {
    key: 'dashboard.view',
    module: 'dashboard',
    sensitive: false,
    defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'ACCOUNTANT', 'MARKETING_MANAGER', 'BRANCH_MANAGER'],
  },
  // Users
  { key: 'users.view', module: 'users', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'BRANCH_MANAGER'] },
  { key: 'users.create', module: 'users', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'users.update', module: 'users', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'users.deactivate', module: 'users', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'users.reset_password', module: 'users', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Roles & permissions
  { key: 'roles.view', module: 'roles', sensitive: false, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'roles.manage', module: 'roles', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Clinic settings
  { key: 'settings.view', module: 'settings', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'BRANCH_MANAGER'] },
  { key: 'settings.update', module: 'settings', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Branches
  {
    key: 'branches.view',
    module: 'branches',
    sensitive: false,
    defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'ACCOUNTANT', 'MARKETING_MANAGER', 'BRANCH_MANAGER'],
  },
  { key: 'branches.manage', module: 'branches', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Patients (personal data: sensitive)
  {
    key: 'patients.view',
    module: 'patients',
    sensitive: true,
    defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'ACCOUNTANT', 'BRANCH_MANAGER'],
  },
  { key: 'patients.create', module: 'patients', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'patients.update', module: 'patients', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'patients.archive', module: 'patients', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'BRANCH_MANAGER'] },
  // Practitioners
  {
    key: 'practitioners.view',
    module: 'practitioners',
    sensitive: false,
    defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'ACCOUNTANT', 'BRANCH_MANAGER'],
  },
  { key: 'practitioners.manage', module: 'practitioners', sensitive: false, defaultRoles: ['CLINIC_ADMIN'] },
  // Appointments
  { key: 'appointments.view', module: 'appointments', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'appointments.create', module: 'appointments', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'appointments.update', module: 'appointments', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'appointments.cancel', module: 'appointments', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  // Communications (WhatsApp messages and contact log contain personal data: sensitive)
  { key: 'communications.view', module: 'communications', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'communications.send', module: 'communications', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'BRANCH_MANAGER'] },
  { key: 'communications.configure', module: 'communications', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // AI receptionist (conversations contain personal data: sensitive)
  { key: 'ai.view', module: 'ai', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'BRANCH_MANAGER'] },
  { key: 'ai.console', module: 'ai', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST'] },
  { key: 'ai.configure', module: 'ai', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Follow-ups and tasks (Phase 5)
  { key: 'followups.view', module: 'followups', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'followups.manage', module: 'followups', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'DENTIST', 'BRANCH_MANAGER'] },
  { key: 'followups.configure', module: 'followups', sensitive: false, defaultRoles: ['CLINIC_ADMIN'] },
  // Marketing campaigns (counts only; sending reaches patients: sensitive)
  { key: 'marketing.view', module: 'marketing', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'MARKETING_MANAGER'] },
  { key: 'marketing.manage', module: 'marketing', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'MARKETING_MANAGER'] },
  // Telephony (call log contains personal data: sensitive)
  { key: 'calls.view', module: 'calls', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'BRANCH_MANAGER'] },
  { key: 'calls.log', module: 'calls', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'BRANCH_MANAGER'] },
  { key: 'calls.configure', module: 'calls', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Finance (Phase 6). A receptionist can bill and take payments but does not see expenses,
  // cash-closing history or financial reports.
  { key: 'finance.view', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'finance.invoice', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'finance.payment', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'finance.void', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'ACCOUNTANT'] },
  { key: 'finance.cash', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'RECEPTIONIST', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'finance.expenses', module: 'finance', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'finance.configure', module: 'finance', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'ACCOUNTANT'] },
  // Reports and analytics (aggregated figures)
  { key: 'reports.activity', module: 'reports', sensitive: false, defaultRoles: ['CLINIC_ADMIN', 'BRANCH_MANAGER'] },
  { key: 'reports.finance', module: 'reports', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  { key: 'reports.export', module: 'reports', sensitive: true, defaultRoles: ['CLINIC_ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'] },
  // Audit
  { key: 'audit.view', module: 'audit', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  // Phase 7: licence, backups, updates. Restoring a backup and installing an update replace the
  // whole installation: no role gets them by default (SUPER_ADMIN has every permission).
  { key: 'system.license', module: 'system', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'system.backup', module: 'system', sensitive: true, defaultRoles: ['CLINIC_ADMIN'] },
  { key: 'system.restore', module: 'system', sensitive: true, defaultRoles: [] },
  { key: 'system.update', module: 'system', sensitive: true, defaultRoles: [] },
]);

export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];
export const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((p) => p.key) as PermissionKey[];

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as string[]).includes(value);
}

/** SUPER_ADMIN implicitly has every permission and cannot be edited. */
export const SUPER_ADMIN_ROLE: SystemRoleKey = 'SUPER_ADMIN';

export function defaultPermissionsForRole(role: SystemRoleKey): PermissionKey[] {
  if (role === SUPER_ADMIN_ROLE) return [...PERMISSION_KEYS];
  return PERMISSION_DEFINITIONS.filter((p) =>
    (p.defaultRoles as readonly SystemRoleKey[]).includes(role),
  ).map((p) => p.key);
}

export function hasPermissions(
  granted: readonly string[],
  required: readonly PermissionKey[],
): boolean {
  return required.every((r) => granted.includes(r));
}
