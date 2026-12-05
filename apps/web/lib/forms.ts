'use client';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from './api';
import type { useI18n } from './i18n';

/**
 * Zod produces English default messages; map common issues to translation keys.
 * Messages already set by shared schemas (e.g. "errors.invalidPhone") take precedence.
 */
z.config({
  customError: (iss) => {
    if (iss.code === 'invalid_type' && iss.input === undefined) return 'errors.fieldRequired';
    if (iss.code === 'too_small' && iss.origin === 'string' && Number(iss.minimum) <= 1) return 'errors.fieldRequired';
    if (iss.code === 'invalid_format' && iss.format === 'email') return 'errors.invalidEmail';
    return 'errors.invalidValue';
  },
});

type I18n = ReturnType<typeof useI18n>;

/** Translates a field error message (translation key) for display. */
export function fieldError(i18n: I18n, message: string | undefined): string | undefined {
  if (!message) return undefined;
  return message.startsWith('errors.') ? i18n.tDynamic(message) : i18n.t('errors.invalidValue');
}

/** Message for any thrown error (ApiError codes are translation keys). */
export function errorMessage(i18n: I18n, error: unknown): string {
  if (error instanceof ApiError) return i18n.tDynamic(error.code);
  return i18n.t('errors.internal');
}

/** Pushes server-side validation issues onto the matching form fields. */
export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>): void {
  if (!(error instanceof ApiError) || !error.issues.length) return;
  for (const issue of error.issues) {
    if (issue.path) setError(issue.path as Path<T>, { type: 'server', message: issue.message });
  }
}
