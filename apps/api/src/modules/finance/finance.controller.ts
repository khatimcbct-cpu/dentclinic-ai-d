import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import {
  cashCloseSchema,
  cashClosingListQuerySchema,
  cashDayQuerySchema,
  cashReopenSchema,
  expenseDeleteSchema,
  expenseListQuerySchema,
  expenseSchema,
  idSchema,
  invoiceCancelSchema,
  invoiceListQuerySchema,
  invoiceSchema,
  paymentListQuerySchema,
  paymentSchema,
  paymentVoidSchema,
  treatmentListQuerySchema,
  treatmentSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { CashService } from './cash.service.js';
import { ExpensesService } from './expenses.service.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentsService } from './payments.service.js';
import { TreatmentsService } from './treatments.service.js';

type Out<T extends z.ZodType> = z.output<T>;

@ApiTags('Finance')
@ApiCookieAuth()
@Controller('treatments')
export class TreatmentsController {
  constructor(private readonly treatments: TreatmentsService) {}

  @Get()
  @RequirePermissions('finance.view')
  @ApiZodQuery(treatmentListQuerySchema)
  list(@Query({ schema: treatmentListQuerySchema }) q: Out<typeof treatmentListQuerySchema>) {
    return this.treatments.list(q);
  }

  @Post()
  @RequirePermissions('finance.configure')
  @ApiZodBody(treatmentSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: treatmentSchema }) body: Out<typeof treatmentSchema>, @ReqMeta() meta: RequestMeta) {
    return this.treatments.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('finance.configure')
  @ApiZodBody(treatmentSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: treatmentSchema }) body: Out<typeof treatmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.treatments.update(auth, id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('finance.configure')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.treatments.remove(auth, id, meta);
  }
}

@ApiTags('Finance')
@ApiCookieAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @RequirePermissions('finance.view')
  @ApiZodQuery(invoiceListQuerySchema)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: invoiceListQuerySchema }) q: Out<typeof invoiceListQuerySchema>) {
    return this.invoices.list(auth, q);
  }

  @Get('totals')
  @RequirePermissions('finance.view')
  @ApiZodQuery(invoiceListQuerySchema)
  totals(@CurrentAuth() auth: AuthContext, @Query({ schema: invoiceListQuerySchema }) q: Out<typeof invoiceListQuerySchema>) {
    return this.invoices.totals(auth, q);
  }

  @Get(':id')
  @RequirePermissions('finance.view')
  byId(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string) {
    return this.invoices.byId(auth, id);
  }

  @Get(':id/document')
  @RequirePermissions('finance.view')
  document(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string) {
    return this.invoices.document(auth, id);
  }

  @Post()
  @RequirePermissions('finance.invoice')
  @ApiZodBody(invoiceSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: invoiceSchema }) body: Out<typeof invoiceSchema>, @ReqMeta() meta: RequestMeta) {
    return this.invoices.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('finance.invoice')
  @ApiZodBody(invoiceSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: invoiceSchema }) body: Out<typeof invoiceSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.invoices.update(auth, id, body, meta);
  }

  @Post(':id/issue')
  @HttpCode(200)
  @RequirePermissions('finance.invoice')
  issue(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.invoices.issue(auth, id, meta);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('finance.void')
  @ApiZodBody(invoiceCancelSchema)
  cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: invoiceCancelSchema }) body: Out<typeof invoiceCancelSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.invoices.cancel(auth, id, body.reason, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('finance.invoice')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.invoices.remove(auth, id, meta);
  }
}

@ApiTags('Finance')
@ApiCookieAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @RequirePermissions('finance.view')
  @ApiZodQuery(paymentListQuerySchema)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: paymentListQuerySchema }) q: Out<typeof paymentListQuerySchema>) {
    return this.payments.list(auth, q);
  }

  @Post()
  @RequirePermissions('finance.payment')
  @ApiZodBody(paymentSchema)
  record(@CurrentAuth() auth: AuthContext, @Body({ schema: paymentSchema }) body: Out<typeof paymentSchema>, @ReqMeta() meta: RequestMeta) {
    return this.payments.record(auth, body, meta);
  }

  @Post(':id/void')
  @HttpCode(200)
  @RequirePermissions('finance.void')
  @ApiZodBody(paymentVoidSchema)
  void(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: paymentVoidSchema }) body: Out<typeof paymentVoidSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.payments.void(auth, id, body.reason, meta);
  }
}

@ApiTags('Finance')
@ApiCookieAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @RequirePermissions('finance.expenses')
  @ApiZodQuery(expenseListQuerySchema)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: expenseListQuerySchema }) q: Out<typeof expenseListQuerySchema>) {
    return this.expenses.list(auth, q);
  }

  @Post()
  @RequirePermissions('finance.expenses')
  @ApiZodBody(expenseSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: expenseSchema }) body: Out<typeof expenseSchema>, @ReqMeta() meta: RequestMeta) {
    return this.expenses.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('finance.expenses')
  @ApiZodBody(expenseSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: expenseSchema }) body: Out<typeof expenseSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.expenses.update(auth, id, body, meta);
  }

  @Post(':id/delete')
  @HttpCode(204)
  @RequirePermissions('finance.expenses')
  @ApiZodBody(expenseDeleteSchema)
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: expenseDeleteSchema }) body: Out<typeof expenseDeleteSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.expenses.remove(auth, id, body.reason, meta);
  }
}

@ApiTags('Finance')
@ApiCookieAuth()
@Controller('cash')
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Get('day')
  @RequirePermissions('finance.cash')
  @ApiZodQuery(cashDayQuerySchema)
  day(@CurrentAuth() auth: AuthContext, @Query({ schema: cashDayQuerySchema }) q: Out<typeof cashDayQuerySchema>) {
    return this.cash.day(auth, q.branchId, q.date);
  }

  @Post('close')
  @RequirePermissions('finance.cash')
  @ApiZodBody(cashCloseSchema)
  close(@CurrentAuth() auth: AuthContext, @Body({ schema: cashCloseSchema }) body: Out<typeof cashCloseSchema>, @ReqMeta() meta: RequestMeta) {
    return this.cash.close(auth, body, meta);
  }

  @Get('closings')
  @RequirePermissions('finance.cash')
  @ApiZodQuery(cashClosingListQuerySchema)
  closings(@CurrentAuth() auth: AuthContext, @Query({ schema: cashClosingListQuerySchema }) q: Out<typeof cashClosingListQuerySchema>) {
    return this.cash.closings(auth, q);
  }

  @Post('closings/:id/reopen')
  @HttpCode(204)
  @RequirePermissions('finance.void')
  @ApiZodBody(cashReopenSchema)
  async reopen(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cashReopenSchema }) body: Out<typeof cashReopenSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.cash.reopen(auth, id, body.reason, meta);
  }
}
