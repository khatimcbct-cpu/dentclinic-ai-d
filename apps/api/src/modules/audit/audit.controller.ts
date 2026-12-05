import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { auditListQuerySchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { RequirePermissions } from '../../common/decorators/auth.decorators.js';
import { AuditService } from './audit.service.js';

@ApiTags('Audit')
@ApiCookieAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermissions('audit.view')
  @ApiZodQuery(auditListQuerySchema)
  list(@Query({ schema: auditListQuerySchema }) query: z.output<typeof auditListQuerySchema>) {
    return this.audit.list(query);
  }
}
