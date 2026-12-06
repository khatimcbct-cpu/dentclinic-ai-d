import { describe, expect, it } from 'vitest';
import { aiSettingsSchema, pseudonymize } from './index.js';

describe('pseudonymize', () => {
  it('redacts phone numbers in common Algerian formats', () => {
    expect(pseudonymize('Appelez le 0550 12 34 56 ou +213 661-23-45-67')).toBe('Appelez le [NUMERO] ou [NUMERO]');
    expect(pseudonymize('00213550123456')).toBe('[NUMERO]');
  });
  it('redacts e-mail addresses', () => {
    expect(pseudonymize('écrivez à amina.b@mail.dz merci')).toBe('écrivez à [EMAIL] merci');
  });
  it('redacts known names, whole words only, case-insensitive, including Arabic', () => {
    expect(pseudonymize('Bonjour je suis amina BENALI', ['Amina Benali'])).toBe('Bonjour je suis [NOM] [NOM]');
    expect(pseudonymize('Aminata vient', ['Amina'])).toBe('Aminata vient');
    expect(pseudonymize('أنا أمينة', ['أمينة'])).toBe('أنا [NOM]');
  });
  it('keeps times and short numbers', () => {
    expect(pseudonymize('demain à 10:30, 2 personnes', ['Al'])).toBe('demain à 10:30, 2 personnes');
  });
});

describe('aiSettingsSchema', () => {
  it('applies safe defaults', () => {
    const v = aiSettingsSchema.parse({});
    expect(v).toMatchObject({ enabled: false, allowBooking: true, allowCancellation: false, whatsappAutoReply: false, maxRepliesPerConversation: 20 });
    expect(v.model).toBeNull();
  });
  it('rejects invalid model names', () => {
    expect(aiSettingsSchema.safeParse({ model: 'gpt 4; drop' }).success).toBe(false);
    expect(aiSettingsSchema.parse({ model: 'gpt-4.1-mini' }).model).toBe('gpt-4.1-mini');
  });
});
