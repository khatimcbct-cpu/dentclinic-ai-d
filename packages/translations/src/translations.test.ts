import { ERROR_CODES, PERMISSION_DEFINITIONS, SYSTEM_ROLES } from '@dentclinic/shared';
import { describe, expect, it } from 'vitest';
import { ar, en, fr, translate } from './index.js';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`),
  );
}

describe('translations', () => {
  it('have identical keys in every language', () => {
    const base = keys(fr).sort();
    expect(keys(ar).sort()).toEqual(base);
    expect(keys(en).sort()).toEqual(base);
  });

  it('have no empty strings', () => {
    for (const dict of [fr, ar, en]) {
      for (const k of keys(dict)) {
        const v = translate(dict, k);
        expect(v.trim(), k).not.toBe('');
        expect(v, k).not.toBe(k);
      }
    }
  });

  it('translate every API error code, permission and system role', () => {
    const all = keys(fr);
    for (const code of Object.values(ERROR_CODES)) expect(all, code).toContain(code);
    for (const p of PERMISSION_DEFINITIONS) {
      expect(fr.permissions).toHaveProperty([p.key]);
      expect(fr.permissionModules).toHaveProperty([p.module]);
    }
    for (const r of SYSTEM_ROLES) expect(fr.roles.systemNames).toHaveProperty([r]);
  });

  it('keeps placeholders consistent across languages', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of keys(fr)) {
      expect(placeholders(translate(ar, k)), k).toBe(placeholders(translate(fr, k)));
      expect(placeholders(translate(en, k)), k).toBe(placeholders(translate(fr, k)));
    }
  });

  it('interpolates and falls back to the key', () => {
    expect(translate(fr, 'dashboard.welcome', { name: 'Amina' })).toBe('Bonjour Amina');
    expect(translate(ar, 'common.pageOf', { page: 1, pages: 3 })).toBe('الصفحة 1 من 3');
    expect(translate(fr, 'does.not.exist')).toBe('does.not.exist');
  });

  it('resolves keys that contain dots (audit actions, permissions)', () => {
    expect(translate(fr, 'audit.actions.setup.completed')).toBe('Installation configurée');
    expect(translate(ar, 'audit.actions.users.password_reset')).toBe('إعادة تعيين كلمة المرور');
    expect(translate(en, 'permissions.users.reset_password')).toBe('Reset passwords');
  });
});
