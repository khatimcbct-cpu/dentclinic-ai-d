import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

export interface WhatsappCredentials {
  phoneNumberId: string;
  accessToken: string;
}

export type SendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; retryable: boolean; code: string; message: string };

export interface PhoneNumberInfo {
  ok: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  message: string | null;
}

/** Meta error codes that mean "try again later" (rate limits, temporary outages). */
const RETRYABLE_CODES = new Set([1, 2, 4, 17, 341, 80007, 130429, 131016, 131048, 131056]);

/** `+213550123456` → `213550123456` (the Cloud API expects digits only). */
export const toWaId = (e164: string) => e164.replace(/^\+/, '');

/**
 * Minimal client for the WhatsApp Business Platform Cloud API (Meta Graph API).
 * It reports exactly what the provider answered: no response is ever synthesised.
 */
@Injectable()
export class WhatsappClient {
  private readonly logger = new Logger(WhatsappClient.name);
  private readonly baseUrl: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.baseUrl = config.WHATSAPP_GRAPH_URL.replace(/\/$/, '');
  }

  sendTemplate(creds: WhatsappCredentials, input: { to: string; name: string; languageCode: string; params: string[] }): Promise<SendResult> {
    const template: Record<string, unknown> = { name: input.name, language: { code: input.languageCode } };
    if (input.params.length) {
      template['components'] = [{ type: 'body', parameters: input.params.map((text) => ({ type: 'text', text })) }];
    }
    return this.send(creds, { messaging_product: 'whatsapp', recipient_type: 'individual', to: toWaId(input.to), type: 'template', template });
  }

  sendText(creds: WhatsappCredentials, input: { to: string; body: string }): Promise<SendResult> {
    return this.send(creds, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toWaId(input.to),
      type: 'text',
      text: { preview_url: false, body: input.body },
    });
  }

  /** Reads the business phone number: validates the ID and token without sending anything. */
  async getPhoneNumber(creds: WhatsappCredentials): Promise<PhoneNumberInfo> {
    try {
      const res = await fetch(`${this.baseUrl}/${encodeURIComponent(creds.phoneNumberId)}?fields=display_phone_number,verified_name`, {
        headers: { Authorization: `Bearer ${creds.accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await res.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
      if (!res.ok) return { ok: false, displayPhone: null, verifiedName: null, message: body.error?.message ?? `HTTP ${res.status}` };
      return { ok: true, displayPhone: body.display_phone_number ?? null, verifiedName: body.verified_name ?? null, message: null };
    } catch (e) {
      return { ok: false, displayPhone: null, verifiedName: null, message: networkMessage(e) };
    }
  }

  /**
   * Downloads an inbound media file (voice note): Graph returns a short-lived URL that must be
   * fetched with the same token. Files larger than `maxBytes` are refused.
   */
  async downloadMedia(creds: WhatsappCredentials, mediaId: string, maxBytes: number): Promise<{ ok: true; data: Buffer; mimeType: string } | { ok: false; message: string }> {
    try {
      const metaRes = await fetch(`${this.baseUrl}/${encodeURIComponent(mediaId)}`, { headers: { Authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(15_000) });
      const meta = (await metaRes.json().catch(() => ({}))) as { url?: string; mime_type?: string; file_size?: number; error?: { message?: string } };
      if (!metaRes.ok || !meta.url) return { ok: false, message: meta.error?.message ?? `HTTP ${metaRes.status}` };
      if (meta.file_size && meta.file_size > maxBytes) return { ok: false, message: 'Media file too large' };
      const fileRes = await fetch(meta.url, { headers: { Authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(30_000) });
      if (!fileRes.ok) return { ok: false, message: `HTTP ${fileRes.status}` };
      const data = Buffer.from(await fileRes.arrayBuffer());
      if (data.length > maxBytes) return { ok: false, message: 'Media file too large' };
      return { ok: true, data, mimeType: meta.mime_type ?? fileRes.headers.get('content-type') ?? 'application/octet-stream' };
    } catch (e) {
      return { ok: false, message: networkMessage(e) };
    }
  }

  private async send(creds: WhatsappCredentials, payload: Record<string, unknown>): Promise<SendResult> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/${encodeURIComponent(creds.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      return { ok: false, retryable: true, code: 'network', message: networkMessage(e) };
    }
    const body = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    const id = body.messages?.[0]?.id;
    if (res.ok && id) return { ok: true, providerMessageId: id };
    const code = body.error?.code;
    const message = [body.error?.message, body.error?.error_data?.details].filter(Boolean).join(' — ') || `HTTP ${res.status}`;
    if (res.ok) this.logger.warn('Provider answered without a message id');
    return {
      ok: false,
      retryable: res.status >= 500 || res.status === 429 || (code !== undefined && RETRYABLE_CODES.has(code)),
      code: code !== undefined ? String(code) : `http_${res.status}`,
      message: message.slice(0, 500),
    };
  }
}

function networkMessage(e: unknown): string {
  if (e instanceof Error && e.name === 'TimeoutError') return 'Timed out while contacting the WhatsApp API';
  return `Could not reach the WhatsApp API${e instanceof Error ? `: ${e.message}` : ''}`.slice(0, 500);
}

/** Verifies Meta's `X-Hub-Signature-256: sha256=<hex HMAC of the raw body with the app secret>`. */
export function verifyWebhookSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const given = Buffer.from(header.slice(7), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
