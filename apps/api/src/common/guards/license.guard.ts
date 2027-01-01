import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type LicenseFeature } from '@dentclinic/shared';
import type { Request } from 'express';
import { LicenseService } from '../../modules/license/license.service.js';
import { MaintenanceService } from '../../modules/license/maintenance.service.js';
import { ALLOW_DURING_MAINTENANCE, ALLOW_READ_ONLY, REQUIRED_FEATURE } from '../decorators/license.decorators.js';
import { AppError } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard, after authentication and permissions. Only state-changing requests are checked:
 * reading clinic records is never blocked by the licence.
 *  - maintenance (update or restore running) → 503;
 *  - licence read-only (trial over, expired, revoked, offline too long) → 403 errors.licenseReadOnly;
 *  - paid option not in the licence → 403 errors.licenseFeature.
 */
@Injectable()
export class LicenseGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly license: LicenseService,
    private readonly maintenance: MaintenanceService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.maintenance.active && !this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_MAINTENANCE, targets)) {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, ERROR_CODES.maintenance, `Maintenance in progress (${this.maintenance.active})`);
    }
    if (this.license.readOnly && !this.reflector.getAllAndOverride<boolean>(ALLOW_READ_ONLY, targets)) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.licenseReadOnly, 'The licence is in read-only mode');
    }
    const feature = this.reflector.getAllAndOverride<LicenseFeature | undefined>(REQUIRED_FEATURE, targets);
    if (feature) this.license.assertFeature(feature);
    return true;
  }
}
