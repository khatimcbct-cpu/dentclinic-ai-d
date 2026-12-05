import { z } from 'zod';
import { SUPPORTED_LOCALES } from '../constants.js';
import { normalizeAlgerianPhone } from '../phone.js';

export const idSchema = z.uuid();
export const localeSchema = z.enum(SUPPORTED_LOCALES);

/** Trimmed string; empty input becomes `null` (so optional fields can be cleared). */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const requiredText = (max: number, min = 1) => z.string().trim().min(min).max(max);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(191));

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(z.email().max(191).nullable());

/** Algerian phone number, normalised to E.164 (+213...). */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const n = normalizeAlgerianPhone(value);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'errors.invalidPhone' });
      return z.NEVER;
    }
    return n.e164;
  });

export const optionalPhone = z
  .string()
  .trim()
  .nullish()
  .transform((value, ctx) => {
    if (!value) return null;
    const n = normalizeAlgerianPhone(value);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'errors.invalidPhone' });
      return z.NEVER;
    }
    return n.e164;
  });

/** Wilaya code; '' / undefined / null mean "not set" (HTML selects submit ''). */
export const wilayaCodeSchema = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().int().min(1).max(69).nullable(),
);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** ISO date (YYYY-MM-DD). */
export const isoDateSchema = z.iso.date();
