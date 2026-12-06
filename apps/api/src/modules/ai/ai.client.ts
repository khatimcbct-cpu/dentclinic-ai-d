import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

export interface ChatToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export type ChatResult =
  | { ok: true; content: string | null; toolCalls: ChatToolCall[]; promptTokens: number; completionTokens: number }
  | { ok: false; status: number | null; message: string };

export type ProbeResult = { ok: true } | { ok: false; status: number | null; message: string };
export type TranscriptionResult = { ok: true; text: string } | { ok: false; status: number | null; message: string };

/**
 * Minimal client for an OpenAI-compatible API. It returns exactly what the provider
 * answered (or the network error): no response is ever invented.
 * Requests ask the provider not to store the completion (`store: false`).
 */
@Injectable()
export class AiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.baseUrl = config.OPENAI_BASE_URL.replace(/\/$/, '');
    this.timeoutMs = config.AI_REQUEST_TIMEOUT * 1000;
  }

  async chat(apiKey: string, input: { model: string; messages: ChatMessage[]; tools?: ToolDefinition[] }): Promise<ChatResult> {
    const res = await this.request(apiKey, '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        ...(input.tools?.length ? { tools: input.tools, tool_choice: 'auto', parallel_tool_calls: false } : {}),
        temperature: 0.3,
        max_completion_tokens: 600,
        store: false,
      }),
    });
    if (!res.ok) return res;
    const body = res.body as {
      choices?: { message?: { content?: string | null; tool_calls?: ChatToolCall[] } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const message = body.choices?.[0]?.message;
    if (!message) return { ok: false, status: res.status, message: 'The provider returned no choice' };
    return {
      ok: true,
      content: message.content ?? null,
      toolCalls: (message.tool_calls ?? []).filter((c) => c.type === 'function' && c.function?.name),
      promptTokens: body.usage?.prompt_tokens ?? 0,
      completionTokens: body.usage?.completion_tokens ?? 0,
    };
  }

  /** Checks the key and that the model exists, without generating anything. */
  async probeModel(apiKey: string, model: string): Promise<ProbeResult> {
    const res = await this.request(apiKey, `/models/${encodeURIComponent(model)}`, { method: 'GET' });
    return res.ok ? { ok: true } : res;
  }

  async transcribe(apiKey: string, input: { model: string; audio: Buffer; mimeType: string; filename: string }): Promise<TranscriptionResult> {
    const form = new FormData();
    form.append('model', input.model);
    form.append('file', new Blob([new Uint8Array(input.audio)], { type: input.mimeType }), input.filename);
    form.append('response_format', 'json');
    const res = await this.request(apiKey, '/audio/transcriptions', { method: 'POST', body: form });
    if (!res.ok) return res;
    const text = (res.body as { text?: unknown }).text;
    if (typeof text !== 'string') return { ok: false, status: res.status, message: 'The provider returned no transcription' };
    return { ok: true, text: text.trim() };
  }

  private async request(apiKey: string, path: string, init: RequestInit): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number | null; message: string }> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const message = e instanceof Error && e.name === 'TimeoutError' ? 'Timed out while contacting the AI provider' : `Could not reach the AI provider${e instanceof Error ? `: ${e.message}` : ''}`;
      return { ok: false, status: null, message: message.slice(0, 500) };
    }
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (!res.ok) return { ok: false, status: res.status, message: (body.error?.message ?? `HTTP ${res.status}`).slice(0, 500) };
    return { ok: true, status: res.status, body };
  }
}
