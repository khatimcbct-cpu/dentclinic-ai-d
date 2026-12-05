import type { fr } from './fr.js';

/** Same nested shape as the French source, with any string values. */
export type DeepStringRecord<T> = { readonly [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]> };
export type Messages = DeepStringRecord<typeof fr>;

type Join<K extends string, P extends string> = `${K}.${P}`;
/** Union of every dot-separated key path that resolves to a string, e.g. "users.title". */
export type MessageKey<T = typeof fr> = {
  [K in keyof T & string]: T[K] extends string ? K : Join<K, MessageKey<T[K]>>;
}[keyof T & string];
