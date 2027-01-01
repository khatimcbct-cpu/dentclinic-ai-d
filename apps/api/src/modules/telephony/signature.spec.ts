import { describe, expect, it } from 'vitest';
import { signTelephonyEvent, verifyTelephonyRequest } from './signature.js';

const secret = 'pbx-secret-0123456789';
const body = Buffer.from('{"callId":"1"}');
const now = 1_767_225_600_000;
const ts = String(now / 1000);

describe('PBX webhook authentication', () => {
  it('accepts a valid signature within the time window', () => {
    const signature = `sha256=${signTelephonyEvent(secret, ts, body)}`;
    expect(verifyTelephonyRequest(secret, body, { timestamp: ts, signature }, now)).toBe(true);
    expect(verifyTelephonyRequest(secret, body, { timestamp: ts, signature: signature.slice(7) }, now)).toBe(true);
  });
  it('rejects a modified body, a wrong secret and replays', () => {
    const signature = signTelephonyEvent(secret, ts, body);
    expect(verifyTelephonyRequest(secret, Buffer.from('{"callId":"2"}'), { timestamp: ts, signature }, now)).toBe(false);
    expect(verifyTelephonyRequest('other', body, { timestamp: ts, signature }, now)).toBe(false);
    expect(verifyTelephonyRequest(secret, body, { timestamp: ts, signature }, now + 301_000)).toBe(false);
    expect(verifyTelephonyRequest(secret, body, { timestamp: 'abc', signature }, now)).toBe(false);
  });
  it('accepts the secret as a bearer token, and nothing else', () => {
    expect(verifyTelephonyRequest(secret, body, { authorization: `Bearer ${secret}` })).toBe(true);
    expect(verifyTelephonyRequest(secret, body, { authorization: 'Bearer nope' })).toBe(false);
    expect(verifyTelephonyRequest(secret, body, {})).toBe(false);
  });
});
