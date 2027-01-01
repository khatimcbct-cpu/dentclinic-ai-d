import { Module } from '@nestjs/common';
import { CashService } from './cash.service.js';
import { ExpensesService } from './expenses.service.js';
import { CashController, ExpensesController, InvoicesController, PaymentsController, TreatmentsController } from './finance.controller.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentsService } from './payments.service.js';
import { TreatmentsService } from './treatments.service.js';

@Module({
  controllers: [TreatmentsController, InvoicesController, PaymentsController, ExpensesController, CashController],
  providers: [TreatmentsService, InvoicesService, PaymentsService, ExpensesService, CashService],
})
export class FinanceModule {}
