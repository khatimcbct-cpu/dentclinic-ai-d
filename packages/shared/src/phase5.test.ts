import { describe, expect, it } from 'vitest';
import {
  campaignSegmentSchema,
  followUpRuleSchema,
  isOptOutReply,
  messageTemplateSchema,
  normalizeCallerNumber,
  patientSchema,
  taskCreateSchema,
  telephonyEventSchema,
} from './index.js';

describe('opt-out replies', () => {
  it.each(['STOP', ' stop ', 'Stop.', 'ARRÊT', 'arret', 'توقف', 'Unsubscribe!'])('recognises %j', (t) => expect(isOptOutReply(t)).toBe(true));
  it.each(['stop please', 'Je veux arrêter le traitement', '', null, 'OK'])('ignores %j', (t) => expect(isOptOutReply(t)).toBe(false));
});

describe('caller numbers', () => {
  it('normalises Algerian and international numbers to E.164', () => {
    expect(normalizeCallerNumber('0550 11 22 33')).toBe('+213550112233');
    expect(normalizeCallerNumber('213550112233')).toBe('+213550112233');
    expect(normalizeCallerNumber('00213 21 23 45 67')).toBe('+21321234567');
    expect(normalizeCallerNumber('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizeCallerNumber('0033612345678')).toBe('+33612345678');
  });
  it('rejects anonymous and internal numbers', () => {
    for (const n of ['anonymous', '201', '', '12345', '+12']) expect(normalizeCallerNumber(n)).toBeNull();
  });
});

describe('telephony events', () => {
  it('accepts the usual PBX spellings', () => {
    const e = telephonyEventSchema.parse({ callId: 'abc', direction: 'inbound', status: 'NO ANSWER', phone: '0550112233' });
    expect(e).toMatchObject({ direction: 'INBOUND', status: 'MISSED', durationSec: 0 });
    expect(telephonyEventSchema.safeParse({ callId: 'abc', direction: 'sideways', status: 'missed', phone: '1' }).success).toBe(false);
  });
});

describe('follow-up rules', () => {
  const base = { name: 'Rappel', action: 'TASK' };
  it('enforces per-trigger delays', () => {
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'RECALL', delayDays: 29 }).success).toBe(false);
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'RECALL', delayDays: 180 }).success).toBe(true);
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'NO_SHOW', delayDays: 0 }).success).toBe(true);
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'AFTER_COMPLETED', delayDays: 0 }).success).toBe(false);
  });
  it('only lets AFTER_COMPLETED rules target an appointment type', () => {
    const typeId = '019b0000-0000-7000-8000-000000000000';
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'AFTER_COMPLETED', delayDays: 2, appointmentTypeId: typeId }).success).toBe(true);
    expect(followUpRuleSchema.safeParse({ ...base, trigger: 'RECALL', delayDays: 180, appointmentTypeId: typeId }).success).toBe(false);
  });
});

describe('tasks, consent and campaigns', () => {
  it('needs a patient or a number for a task', () => {
    const dueAt = new Date().toISOString();
    expect(taskCreateSchema.safeParse({ title: 'Rappeler', dueAt }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ title: 'Rappeler', dueAt, phone: '+213550112233' }).success).toBe(true);
  });
  it('requires WhatsApp consent for marketing consent', () => {
    const p = { firstName: 'A', lastName: 'B', sex: 'MALE', phone: '0550112233' };
    expect(patientSchema.safeParse({ ...p, marketingConsent: true }).success).toBe(false);
    expect(patientSchema.safeParse({ ...p, marketingConsent: true, whatsappConsent: true }).success).toBe(true);
  });
  it('limits marketing templates to non-appointment variables', () => {
    const t = { purpose: 'MARKETING', locale: 'fr', providerName: 'promo', languageCode: 'fr' };
    expect(messageTemplateSchema.safeParse({ ...t, body: 'Bonjour {{1}}', variables: ['patientFirstName'] }).success).toBe(true);
    expect(messageTemplateSchema.safeParse({ ...t, body: 'Le {{1}}', variables: ['date'] }).success).toBe(false);
  });
  it('defaults and validates segments', () => {
    expect(campaignSegmentSchema.parse({})).toEqual({
      inactiveMonthsMin: null, visitedWithinMonths: null, ageMin: null, ageMax: null, sex: null, wilayaCodes: [], branchId: null, locale: null, excludeWithUpcoming: true,
    });
    expect(campaignSegmentSchema.safeParse({ inactiveMonthsMin: 12, visitedWithinMonths: 6 }).success).toBe(false);
    expect(campaignSegmentSchema.safeParse({ ageMin: '', ageMax: '40' }).data?.ageMax).toBe(40);
  });
});
