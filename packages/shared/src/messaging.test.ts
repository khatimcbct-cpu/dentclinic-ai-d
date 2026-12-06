import { describe, expect, it } from 'vitest';
import {
  contactLogSchema,
  countPlaceholders,
  messageListQuerySchema,
  messageTemplateSchema,
  renderTemplate,
  sendTextSchema,
  whatsappSettingsSchema,
} from './schemas/messaging.js';

describe('template placeholders', () => {
  it('counts the highest {{n}}', () => {
    expect(countPlaceholders('Bonjour {{1}}, le {{2}} à {{3}}')).toBe(3);
    expect(countPlaceholders('Pas de variable')).toBe(0);
  });
  it('renders values and leaves missing ones visible', () => {
    expect(renderTemplate('Bonjour {{1}}, le {{2}}', ['Yacine', '12/12'])).toBe('Bonjour Yacine, le 12/12');
    expect(renderTemplate('{{1}} {{2}}', ['A'])).toBe('A {{2}}');
  });
});

describe('messageTemplateSchema', () => {
  const base = { purpose: 'APPOINTMENT_REMINDER', locale: 'fr', providerName: 'rappel_rdv', languageCode: 'fr', isActive: true };
  it('requires one variable per placeholder', () => {
    expect(messageTemplateSchema.safeParse({ ...base, body: 'Bonjour {{1}} {{2}}', variables: ['patientFirstName'] }).success).toBe(false);
    expect(messageTemplateSchema.safeParse({ ...base, body: 'Bonjour {{1}}', variables: ['patientFirstName'] }).success).toBe(true);
  });
  it('refuses clinical variables and invalid provider names', () => {
    expect(messageTemplateSchema.safeParse({ ...base, body: '{{1}}', variables: ['reason'] }).success).toBe(false);
    expect(messageTemplateSchema.safeParse({ ...base, providerName: 'Rappel RDV', body: 'x', variables: [] }).success).toBe(false);
  });
});

describe('whatsappSettingsSchema', () => {
  it('accepts empty IDs as null and validates numeric IDs', () => {
    expect(whatsappSettingsSchema.parse({ phoneNumberId: '' }).phoneNumberId).toBeNull();
    expect(whatsappSettingsSchema.safeParse({ phoneNumberId: 'abc' }).success).toBe(false);
  });
  it('bounds the reminder delay', () => {
    expect(whatsappSettingsSchema.safeParse({ reminderHoursBefore: 1 }).success).toBe(false);
    expect(whatsappSettingsSchema.parse({}).reminderHoursBefore).toBe(24);
  });
});

describe('send and log schemas', () => {
  const id = '01937f5e-1234-7abc-8def-0123456789ab';
  it('needs a patient or a phone, not both', () => {
    expect(sendTextSchema.safeParse({ body: 'x' }).success).toBe(false);
    expect(sendTextSchema.safeParse({ patientId: id, phone: '0550112233', body: 'x' }).success).toBe(false);
    expect(sendTextSchema.safeParse({ phone: '+213550112233', body: 'x' }).success).toBe(true);
    expect(messageListQuerySchema.safeParse({}).success).toBe(false);
  });
  it('only logs non-WhatsApp channels', () => {
    expect(contactLogSchema.safeParse({ patientId: id, channel: 'WHATSAPP', direction: 'OUTBOUND', body: 'x' }).success).toBe(false);
    expect(contactLogSchema.safeParse({ patientId: id, channel: 'PHONE', direction: 'OUTBOUND', body: 'Appel' }).success).toBe(true);
  });
});
