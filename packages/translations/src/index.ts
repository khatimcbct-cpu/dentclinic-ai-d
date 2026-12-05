import type { Locale } from '@dentclinic/shared';
import { ar } from './ar.js';
import { en } from './en.js';
import { fr } from './fr.js';
import type { Messages } from './types.js';

export type { DeepStringRecord, MessageKey, Messages } from './types.js';
export { ar, en, fr };

export const messages: Record<Locale, Messages> = { fr, ar, en };

export function getMessages(locale: Locale): Messages {
  return messages[locale] ?? fr;
}

/**
 * Resolves a key path. Keys may themselves contain dots (e.g. "audit.actions.users.created"
 * or "permissions.users.view"), so at each level the longest matching key wins.
 */
function resolve(node: unknown, parts: string[]): unknown {
  if (parts.length === 0) return node;
  if (!node || typeof node !== 'object') return undefined;
  const record = node as Record<string, unknown>;
  for (let i = parts.length; i > 0; i--) {
    const candidate = parts.slice(0, i).join('.');
    if (candidate in record) {
      const found = resolve(record[candidate], parts.slice(i));
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** Resolves a key and interpolates {placeholders}. Falls back to French, then to the key. */
export function translate(dict: Messages, key: string, vars?: Record<string, string | number>): string {
  const parts = key.split('.');
  let value = resolve(dict, parts);
  if (typeof value !== 'string') value = resolve(fr, parts);
  if (typeof value !== 'string') return key;
  return vars ? value.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : value;
}
