import { HttpStatus, StandardSchemaValidationPipe } from '@nestjs/common';
import { ERROR_CODES } from '@dentclinic/shared';
import { AppError } from './errors.js';

/**
 * Global validation: every `@Body({ schema })`, `@Query({ schema })` and
 * `@Param(name, { schema })` is validated with the shared Zod schemas.
 * Issue messages are translation keys when the schema provides one.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    transform: true,
    exceptionFactory: (issues) =>
      new AppError(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.validation,
        'Validation failed',
        issues.slice(0, 50).map((i) => ({
          path: (i.path ?? []).map((p) => (typeof p === 'object' ? String(p.key) : String(p))).join('.'),
          message: i.message,
        })),
      ),
  });
}
