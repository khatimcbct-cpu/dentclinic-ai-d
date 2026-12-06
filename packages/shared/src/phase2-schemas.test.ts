import { describe, expect, it } from 'vitest';
import { appointmentListQuerySchema, appointmentSchema, canTransition } from './schemas/appointments.js';
import { patientSchema } from './schemas/patients.js';
import { practitionerSchema } from './schemas/practitioners.js';
import { appointmentTypeSchema } from './schemas/rooms.js';

const id = '01939a9e-6f1b-7c2a-9d3e-1a2b3c4d5e6f';

describe('patientSchema', () => {
  const base = { firstName: 'Yacine', lastName: 'Bouzid', sex: 'MALE', phone: '0550 12 34 56' };

  it('normalises phones and fills defaults', () => {
    const p = patientSchema.parse({ ...base, dateOfBirth: '', wilayaCode: '', primaryBranchId: '', source: '' });
    expect(p.phone).toBe('+213550123456');
    expect(p.dateOfBirth).toBeNull();
    expect(p.primaryBranchId).toBeNull();
    expect(p.source).toBeNull();
    expect(p.insuranceType).toBe('NONE');
    expect(p.smsConsent).toBe(false);
  });

  it('requires a patient or guardian phone', () => {
    const r = patientSchema.safeParse({ ...base, phone: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('errors.patientPhoneRequired');
    expect(patientSchema.safeParse({ ...base, phone: '', guardianPhone: '0661234567' }).success).toBe(true);
  });

  it('rejects future and implausible birth dates', () => {
    expect(patientSchema.safeParse({ ...base, dateOfBirth: '2999-01-01' }).success).toBe(false);
    expect(patientSchema.safeParse({ ...base, dateOfBirth: '1850-01-01' }).success).toBe(false);
    expect(patientSchema.safeParse({ ...base, dateOfBirth: '1990-05-17' }).success).toBe(true);
  });
});

describe('appointmentSchema', () => {
  const base = { branchId: id, patientId: id, practitionerId: id, date: '2026-12-06', startTime: '10:30', durationMinutes: '30' };

  it('accepts a valid appointment and coerces the duration', () => {
    const a = appointmentSchema.parse({ ...base, roomId: '', typeId: '' });
    expect(a.durationMinutes).toBe(30);
    expect(a.roomId).toBeNull();
    expect(a.source).toBe('FRONT_DESK');
  });

  it('rejects invalid times, durations and past-midnight endings', () => {
    expect(appointmentSchema.safeParse({ ...base, startTime: '25:00' }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, durationMinutes: 7 }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, startTime: '23:45', durationMinutes: 30 }).success).toBe(false);
  });

  it('requires a date range unless a patient is given', () => {
    expect(appointmentListQuerySchema.safeParse({}).success).toBe(false);
    expect(appointmentListQuerySchema.safeParse({ patientId: id }).success).toBe(true);
    expect(appointmentListQuerySchema.safeParse({ from: '2026-12-07', to: '2026-12-06' }).success).toBe(false);
  });
});

describe('status transitions', () => {
  it('follows the appointment lifecycle', () => {
    expect(canTransition('SCHEDULED', 'CONFIRMED')).toBe(true);
    expect(canTransition('CONFIRMED', 'ARRIVED')).toBe(true);
    expect(canTransition('ARRIVED', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'COMPLETED')).toBe(true);
    expect(canTransition('COMPLETED', 'SCHEDULED')).toBe(false);
    expect(canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(canTransition('SCHEDULED', 'COMPLETED')).toBe(false);
  });
});

describe('practitioner and type schemas', () => {
  it('requires at least one branch', () => {
    expect(practitionerSchema.safeParse({ firstName: 'Samir', lastName: 'Meziane', branchIds: [] }).success).toBe(false);
    expect(practitionerSchema.parse({ firstName: 'Samir', lastName: 'Meziane', branchIds: [id], userId: '' }).userId).toBeNull();
  });

  it('enforces 5-minute duration steps', () => {
    expect(appointmentTypeSchema.safeParse({ name: 'Détartrage', durationMinutes: 32 }).success).toBe(false);
    expect(appointmentTypeSchema.parse({ name: 'Détartrage', durationMinutes: '45' }).durationMinutes).toBe(45);
  });
});
