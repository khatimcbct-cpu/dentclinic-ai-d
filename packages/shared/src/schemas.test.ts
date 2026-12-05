import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  clinicSettingsSchema,
  createUserSchema,
  DEFAULT_WORKING_HOURS,
  passwordSchema,
  setupSchema,
  WILAYAS,
} from './index.js';

const uuid = '0193a6f4-8e2b-7c3d-9a1e-2b3c4d5e6f70';

describe('passwordSchema', () => {
  it('accepts a long password with letters and digits', () => {
    expect(passwordSchema.safeParse('Tlemcen2026!').success).toBe(true);
    expect(passwordSchema.safeParse('كلمةسرطويلة2026').success).toBe(true);
  });
  it.each(['short1', 'onlyletterslong', '12345678901'])('rejects %s', (pw) => {
    expect(passwordSchema.safeParse(pw).success).toBe(false);
  });
  it('rejects reusing the current password', () => {
    const r = changePasswordSchema.safeParse({ currentPassword: 'Same12345678', newPassword: 'Same12345678' });
    expect(r.success).toBe(false);
  });
});

describe('createUserSchema', () => {
  const base = {
    firstName: ' Amina ',
    lastName: 'Benali',
    email: 'Amina@Clinic.DZ',
    phone: '0550 12 34 56',
    roleIds: [uuid],
    password: 'Receptions2026',
  };
  it('normalises email, phone and names', () => {
    const r = createUserSchema.parse({ ...base, allBranches: true });
    expect(r.email).toBe('amina@clinic.dz');
    expect(r.phone).toBe('+213550123456');
    expect(r.firstName).toBe('Amina');
    expect(r.locale).toBe('fr');
    expect(r.mustChangePassword).toBe(true);
  });
  it('requires a branch unless the user has access to all branches', () => {
    expect(createUserSchema.safeParse(base).success).toBe(false);
    expect(createUserSchema.safeParse({ ...base, branchIds: [uuid] }).success).toBe(true);
  });
  it('rejects an invalid phone number with a translatable message', () => {
    const r = createUserSchema.safeParse({ ...base, allBranches: true, phone: '12' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('errors.invalidPhone');
  });
});

describe('setupSchema', () => {
  it('turns empty optional clinic fields into null', () => {
    const r = setupSchema.parse({
      setupToken: 'a'.repeat(32),
      locale: 'ar',
      clinic: { name: 'Cabinet Dentaire El Amel', phone: '', email: '', wilayaCode: 16 },
      admin: { firstName: 'Karim', lastName: 'Haddad', email: 'karim@example.dz', password: 'Admin123456' },
    });
    expect(r.clinic).toMatchObject({ phone: null, email: null, wilayaCode: 16, commune: null });
  });
  it('treats an empty wilaya select as "not set"', () => {
    const base = {
      setupToken: 'a'.repeat(32),
      locale: 'fr',
      admin: { firstName: 'K', lastName: 'H', email: 'k@example.dz', password: 'Admin123456' },
    };
    expect(setupSchema.parse({ ...base, clinic: { name: 'Cabinet', wilayaCode: '' } }).clinic.wilayaCode).toBeNull();
    expect(setupSchema.parse({ ...base, clinic: { name: 'Cabinet', wilayaCode: '31' } }).clinic.wilayaCode).toBe(31);
    expect(setupSchema.safeParse({ ...base, clinic: { name: 'Cabinet', wilayaCode: '0' } }).success).toBe(false);
  });
});

describe('clinicSettingsSchema', () => {
  const settings = {
    name: 'Clinique',
    defaultLocale: 'fr',
    defaultAppointmentMinutes: 30,
    workingHours: DEFAULT_WORKING_HOURS,
    sessionIdleMinutes: 60,
  };
  it('defaults timezone and currency for Algeria', () => {
    const r = clinicSettingsSchema.parse(settings);
    expect(r.timezone).toBe('Africa/Algiers');
    expect(r.currency).toBe('DZD');
  });
  it('rejects a closing time before the opening time', () => {
    const r = clinicSettingsSchema.safeParse({
      ...settings,
      workingHours: { ...DEFAULT_WORKING_HOURS, sun: { open: true, start: '17:00', end: '08:00' } },
    });
    expect(r.success).toBe(false);
  });
});

describe('WILAYAS', () => {
  it('contains 58 wilayas with sequential codes', () => {
    expect(WILAYAS).toHaveLength(58);
    WILAYAS.forEach((w, i) => expect(w.code).toBe(i + 1));
  });
});
