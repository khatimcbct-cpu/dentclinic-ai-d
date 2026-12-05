import { describe, expect, it } from 'vitest';
import {
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  defaultPermissionsForRole,
  hasPermissions,
} from './permissions.js';

describe('permission catalogue', () => {
  it('has unique keys in module.action form', () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    for (const p of PERMISSION_DEFINITIONS) {
      expect(p.key).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(p.key.startsWith(`${p.module}.`)).toBe(true);
    }
  });

  it('gives SUPER_ADMIN every permission', () => {
    expect(defaultPermissionsForRole('SUPER_ADMIN')).toEqual(PERMISSION_KEYS);
  });

  it('does not give receptionists user, role, settings or audit administration', () => {
    const perms = defaultPermissionsForRole('RECEPTIONIST');
    expect(perms).toContain('dashboard.view');
    for (const forbidden of ['users.create', 'roles.manage', 'settings.update', 'audit.view']) {
      expect(perms).not.toContain(forbidden);
    }
  });

  it('checks that all required permissions are granted', () => {
    expect(hasPermissions(['users.view', 'users.create'], ['users.view'])).toBe(true);
    expect(hasPermissions(['users.view'], ['users.view', 'users.create'])).toBe(false);
    expect(hasPermissions([], [])).toBe(true);
  });
});
