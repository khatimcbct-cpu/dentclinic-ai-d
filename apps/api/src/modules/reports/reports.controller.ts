import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { reportExportQuerySchema, reportQuerySchema, type PermissionKey } from '@dentclinic/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta } from '../../common/decorators/auth.decorators.js';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { ReportsExportService } from './reports-export.service.js';
import { ReportsService } from './reports.service.js';

/**
 * Each report section checks its own permission (reports.activity, reports.finance, marketing.view);
 * a user holding none of them is refused.
 */
@ApiTags('Reports')
@ApiCookieAuth()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exporter: ReportsExportService,
  ) {}

  @Get()
  @ApiZodQuery(reportQuerySchema)
  report(@CurrentAuth() auth: AuthContext, @Query({ schema: reportQuerySchema }) q: z.output<typeof reportQuerySchema>) {
    if (!(['reports.activity', 'reports.finance', 'marketing.view'] as PermissionKey[]).some((p) => this.reports.can(auth, p))) throw Errors.forbidden();
    return this.reports.report(auth, q);
  }

  /** CSV download (requires reports.export and the dataset's permission). */
  @Get('export')
  @ApiZodQuery(reportExportQuerySchema)
  async export(
    @CurrentAuth() auth: AuthContext,
    @Query({ schema: reportExportQuerySchema }) q: z.output<typeof reportExportQuerySchema>,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const file = await this.exporter.export(auth, q, meta);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return file.body;
  }
}
