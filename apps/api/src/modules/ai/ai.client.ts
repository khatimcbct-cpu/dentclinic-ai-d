import { Inject, Injectable } from '@nestjs/common';
import { AI_PROVIDER_PRESETS, type AiProvider } from '@dentclinic/shared';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

/** Where requests go: the provider decides the request format, baseUrl the address. */
export interface AiEndpoint {
  provider: AiProvider;
  baseUrl: string;
}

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
export type ModelsResult = { ok: true; models: string[] } | { ok: false; status: number | null; message: string };
export type TranscriptionResult = { ok: true; text: string } | { ok: false; status: number | null; message: string };

/** Replies are short WhatsApp messages: a low limit keeps answers fast. */
export const MAX_REPLY_TOKENS = 400;

/**
 * Minimal client for an OpenAI-compatible API (OpenAI, Groq, Google Gemini, OpenRouter, or any
 * compatible server). It returns exactly what the provider answered (or the network error): no
 * response is ever invented. OpenAI is asked not to store the completion (`store: false`); the other
 * providers receive only the standard fields, because some refuse unknown ones.
 */
@Injectable()
export class AiClient {
  private readonly openaiBaseUrl: string;
  private readonly timeoutMs: number;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.openaiBaseUrl = config.OPENAI_BASE_URL.replace(/\/$/, '');
    this.timeoutMs = config.AI_REQUEST_TIMEOUT * 1000;
  }

  /** Address of a provider: its preset, OPENAI_BASE_URL for OpenAI, or the one typed for custom. */
  endpoint(provider: AiProvider, customBaseUrl: string | null): AiEndpoint | null {
    const url = provider === 'openai' ? this.openaiBaseUrl : provider === 'custom' ? customBaseUrl : AI_PROVIDER_PRESETS[provider].baseUrl;
    return url ? { provider, baseUrl: url.replace(/\/$/, '') } : null;
  }

  async chat(endpoint: AiEndpoint, apiKey: string, input: { model: string; messages: ChatMessage[]; tools?: ToolDefinition[] }): Promise<ChatResult> {
    const tools = input.tools?.length
      ? {
          tools: input.tools,
          tool_choice: 'auto',
          // One tool call at a time keeps the booking steps in order (not understood by every provider).
          ...(endpoint.provider === 'openai' || endpoint.provider === 'groq' ? { parallel_tool_calls: false } : {}),
        }
      : {};
    const limits = endpoint.provider === 'openai' ? { max_completion_tokens: MAX_REPLY_TOKENS, store: false } : { max_tokens: MAX_REPLY_TOKENS };
    const res = await this.request(endpoint, apiKey, '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: input.model, messages: input.messages, ...tools, temperature: 0.3, ...limits }),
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

  /** Model identifiers the key can use, sorted. */
  async listModels(endpoint: AiEndpoint, apiKey: string): Promise<ModelsResult> {
    const res = await this.request(endpoint, apiKey, '/models', { method: 'GET' });
    if (!res.ok) return res;
    const data = (res.body as { data?: { id?: unknown }[] }).data;
    if (!Array.isArray(data)) return { ok: false, status: res.status, message: 'The provider returned no model list' };
    // Gemini lists "models/gemini-…"; requests use the bare name.
    const ids = data.map((m) => (typeof m.id === 'string' ? m.id.replace(/^models\//, '') : null)).filter((id): id is string => !!id);
    return { ok: true, models: [...new Set(ids)].sort((a, b) => a.localeCompare(b)) };
  }

  /** Checks the key and that the model exists, without generating anything. */
  async probeModel(endpoint: AiEndpoint, apiKey: string, model: string): Promise<ProbeResult> {
    const list = await this.listModels(endpoint, apiKey);
    if (list.ok) {
      return list.models.includes(model) ? { ok: true } : { ok: false, status: 404, message: `The model "${model}" is not available with this key` };
    }
    if (list.status === 401 || list.status === 403) return list;
    // Some compatible servers do not list models: ask for this one.
    const res = await this.request(endpoint, apiKey, `/models/${encodeURIComponent(model)}`, { method: 'GET' });
    return res.ok ? { ok: true } : res;
  }

  async transcribe(endpoint: AiEndpoint, apiKey: string, input: { model: string; audio: Buffer; mimeType: string; filename: string }): Promise<TranscriptionResult> {
    const form = new FormData();
    form.append('model', input.model);
    form.append('file', new Blob([new Uint8Array(input.audio)], { type: input.mimeType }), input.filename);
    form.append('response_format', 'json');
    const res = await this.request(endpoint, apiKey, '/audio/transcriptions', { method: 'POST', body: form });
    if (!res.ok) return res;
    const text = (res.body as { text?: unknown }).text;
    if (typeof text !== 'string') return { ok: false, status: res.status, message: 'The provider returned no transcription' };
    return { ok: true, text: text.trim() };
  }

  private async request(endpoint: AiEndpoint, apiKey: string, path: string, init: RequestInit): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number | null; message: string }> {
    let res: Response;
    try {
      res = await fetch(`${endpoint.baseUrl}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const message = e instanceof Error && e.name === 'TimeoutError' ? 'Timed out while contacting the AI provider' : `Could not reach the AI provider${e instanceof Error ? `: ${e.message}` : ''}`;
      return { ok: false, status: null, message: message.slice(0, 500) };
    }
    const raw = (await res.json().catch(() => ({}))) as unknown;
    // Gemini answers errors as an array.
    const body = (Array.isArray(raw) ? raw[0] : raw) as { error?: { message?: string } } | undefined;
    if (!res.ok) return { ok: false, status: res.status, message: (body?.error?.message ?? `HTTP ${res.status}`).slice(0, 500) };
    return { ok: true, status: res.status, body: raw };
  }
}
