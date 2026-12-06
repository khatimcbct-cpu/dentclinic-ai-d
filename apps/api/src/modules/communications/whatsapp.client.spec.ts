import { createHmac } from 'node:crypto';
import { toWaId, verifyWebhookSignature } from './whatsapp.client.js';

describe('verifyWebhookSignature', () => {
  const secret = 'app-secret';
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const sign = (b: Buffer, s = secret) => `sha256=${createHmac('sha256', s).update(b).digest('hex')}`;

  it('accepts the HMAC of the exact raw body', () => {
    expect(verifyWebhookSignature(body, sign(body), secret)).toBe(true);
  });
  it('rejects a missing, malformed or wrong signature', () => {
    expect(verifyWebhookSignature(body, undefined, secret)).toBe(false);
    expect(verifyWebhookSignature(body, 'sha1=abc', secret)).toBe(false);
    expect(verifyWebhookSignature(body, 'sha256=zz', secret)).toBe(false);
    expect(verifyWebhookSignature(body, sign(body, 'other'), secret)).toBe(false);
  });
  it('rejects a modified body (even whitespace)', () => {
    expect(verifyWebhookSignature(Buffer.from('{"object": "whatsapp_business_account"}'), sign(body), secret)).toBe(false);
  });
});

describe('toWaId', () => {
  it('strips the plus sign', () => expect(toWaId('+213550112233')).toBe('213550112233'));
});
