import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode } from '@dentclinic/shared';

/**
 * Application error carrying a stable, translatable error code.
 * The human-readable `message` is English and meant for logs/API consumers;
 * the web front-end displays the translation of `code`.
 */
export class AppError extends HttpException {
  constructor(status: HttpStatus, code: ErrorCode | string, message: string, issues?: { path: string; message: string }[]) {
    super({ statusCode: status, code, message, ...(issues ? { issues } : {}) }, status);
    this.code = code;
  }

  readonly code: string;
}

export const Errors = {
  notFound: (what = 'Resource') => new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.notFound, `${what} not found`),
  forbidden: (message = 'You do not have permission to perform this action') =>
    new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.forbidden, message),
  unauthenticated: () => new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.unauthenticated, 'Authentication required'),
  conflict: (code: ErrorCode, message: string) => new AppError(HttpStatus.CONFLICT, code, message),
  badRequest: (code: ErrorCode | string, message: string) => new AppError(HttpStatus.BAD_REQUEST, code, message),
};
