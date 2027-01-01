import { z } from 'zod';
import { PAYMENT_METHODS } from '../constants.js';
import { MAX_AMOUNT_CENTS, type PaymentState } from '../money.js';
import { idSchema, isoDateSchema, optionalText, paginationQuerySchema, requiredText } from './common.js';
import { optionalIdSchema } from './patients.js';

/**
 * Finance (Phase 6). Every amount in these schemas and DTOs is an integer number of
 * **centimes** (1 DZD = 100): use `parseAmount` / `formatAmount` from money.ts at the edges.
 */
export const centsSchema = z.coerce.number().int('errors.amountInvalid').min(0, 'errors.amountInvalid').max(MAX_AMOUNT_CENTS, 'errors.amountInvalid');
export const positiveCentsSchema = centsSchema.refine((v) => v > 0, { message: 'errors.amountPositive' });

const optionalIsoDate = z.preprocess((v) => (v === '' ? null : v), isoDateSchema.nullish()).transform((v) => v ?? null);
const reason = requiredText(255, 3);
/** Query-string flag: only "true" enables it ("false" must not coerce to true). */
const queryFlag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const PAYMENT_STATES = ['UNPAID', 'PARTIAL', 'PAID'] as const;
export const EXPENSE_CATEGORIES = [
  'SUPPLIES',
  'LABORATORY',
  'RENT',
  'SALARIES',
  'UTILITIES',
  'EQUIPMENT',
  'MAINTENANCE',
  'TAXES',
  'MARKETING',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const INVOICE_MAX_LINES = 50;

// ─── Treatments (price list) ───

export const treatmentSchema = z.object({
  code: z
    .string()
    .trim()
    .max(20)
    .regex(/^[A-Za-z0-9._-]*$/, 'errors.invalidValue')
    .nullish()
    .transform((v) => (v ? v.toUpperCase() : null)),
  name: requiredText(150),
  category: optionalText(80),
  price: centsSchema,
  isActive: z.boolean().default(true),
});
export type TreatmentInput = z.input<typeof treatmentSchema>;

export const treatmentListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  includeInactive: queryFlag,
});

export interface TreatmentDto {
  id: string;
  code: string | null;
  name: string;
  category: string | null;
  price: number;
  isActive: boolean;
}

// ─── Invoices ───

export const invoiceLineSchema = z
  .object({
    treatmentId: optionalIdSchema,
    description: requiredText(200),
    quantity: z.coerce.number().int().min(1).max(99),
    unitPrice: centsSchema,
    discount: centsSchema.default(0),
  })
  .refine((l) => l.discount <= l.quantity * l.unitPrice, { message: 'errors.discountTooHigh', path: ['discount'] });
export type InvoiceLineInput = z.input<typeof invoiceLineSchema>;

export const invoiceSchema = z
  .object({
    patientId: idSchema,
    branchId: idSchema,
    practitionerId: optionalIdSchema,
    appointmentId: optionalIdSchema,
    dueDate: optionalIsoDate,
    discount: centsSchema.default(0),
    /** Printed on the invoice: administrative text only. */
    notes: optionalText(1000),
    lines: z.array(invoiceLineSchema).min(1, 'errors.invoiceEmpty').max(INVOICE_MAX_LINES),
    /** Issue immediately after saving (assigns the number; the invoice can no longer be edited). */
    issue: z.boolean().default(false),
  })
  .superRefine((inv, ctx) => {
    const subtotal = inv.lines.reduce((s, l) => s + Math.max(0, l.quantity * l.unitPrice - l.discount), 0);
    if (inv.discount > subtotal) ctx.addIssue({ code: 'custom', message: 'errors.discountTooHigh', path: ['discount'] });
    if (subtotal > MAX_AMOUNT_CENTS) ctx.addIssue({ code: 'custom', message: 'errors.amountInvalid', path: ['lines'] });
  });
export type InvoiceInput = z.input<typeof invoiceSchema>;

export const invoiceListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  /** OUTSTANDING = issued and not fully paid. */
  payment: z.enum([...PAYMENT_STATES, 'OUTSTANDING']).optional(),
  patientId: idSchema.optional(),
  branchId: idSchema.optional(),
  practitionerId: idSchema.optional(),
  /** Issue date range (drafts have none and are listed regardless of the range). */
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const invoiceCancelSchema = z.object({ reason });

export interface InvoiceLineDto {
  id: string;
  treatmentId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
}

export interface InvoiceDto {
  id: string;
  number: string | null;
  status: InvoiceStatus;
  paymentState: PaymentState;
  patient: { id: string; fileNumber: string; name: string; phone: string | null };
  branch: { id: string; name: string };
  practitioner: { id: string; name: string } | null;
  appointmentId: string | null;
  issueDate: string | null;
  dueDate: string | null;
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  balance: number;
  createdAt: string;
}

export interface InvoiceDetailDto extends InvoiceDto {
  lines: InvoiceLineDto[];
  payments: PaymentDto[];
  notes: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  issuedAt: string | null;
  issuedByName: string | null;
  createdByName: string | null;
}

/** Issuer block of a printed invoice (clinic legal identity + the branch that issued it). */
export interface InvoiceIssuerDto {
  name: string;
  legalName: string | null;
  address: string | null;
  commune: string | null;
  wilayaCode: number | null;
  phone: string | null;
  email: string | null;
  nif: string | null;
  nis: string | null;
  rc: string | null;
  articleImposition: string | null;
  branch: { name: string; address: string | null; commune: string | null; wilayaCode: number | null; phone: string | null };
}

export interface InvoiceDocumentDto {
  invoice: InvoiceDetailDto;
  issuer: InvoiceIssuerDto;
}

export interface InvoiceTotalsDto {
  /** Issued invoices in the filter (cancelled ones excluded). */
  count: number;
  invoiced: number;
  paid: number;
  balance: number;
}

// ─── Payments ───

export const paymentSchema = z.object({
  invoiceId: idSchema,
  amount: positiveCentsSchema,
  method: paymentMethodSchema,
  reference: optionalText(100),
  /** Defaults to now. Cannot be in the future. */
  paidAt: z.preprocess((v) => (v === '' ? undefined : v), z.iso.datetime({ offset: true }).optional()),
  note: optionalText(255),
});
export type PaymentInput = z.input<typeof paymentSchema>;

export const paymentListQuerySchema = paginationQuerySchema.extend({
  method: paymentMethodSchema.optional(),
  branchId: idSchema.optional(),
  patientId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  includeVoided: queryFlag,
});

export const paymentVoidSchema = z.object({ reason });

export interface PaymentDto {
  id: string;
  number: string;
  invoiceId: string;
  invoiceNumber: string | null;
  patient: { id: string; fileNumber: string; name: string };
  branchId: string;
  amount: number;
  method: (typeof PAYMENT_METHODS)[number];
  reference: string | null;
  paidAt: string;
  note: string | null;
  receivedByName: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

// ─── Expenses ───

export const expenseSchema = z.object({
  branchId: idSchema,
  category: z.enum(EXPENSE_CATEGORIES),
  description: requiredText(200),
  supplier: optionalText(150),
  amount: positiveCentsSchema,
  method: paymentMethodSchema,
  reference: optionalText(100),
  expenseDate: isoDateSchema,
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export const expenseListQuerySchema = paginationQuerySchema.extend({
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  branchId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const expenseDeleteSchema = z.object({ reason });

export interface ExpenseDto {
  id: string;
  branch: { id: string; name: string };
  category: ExpenseCategory;
  description: string;
  supplier: string | null;
  amount: number;
  method: (typeof PAYMENT_METHODS)[number];
  reference: string | null;
  expenseDate: string;
  createdByName: string | null;
  createdAt: string;
}

// ─── Cash register ───

export const cashDayQuerySchema = z.object({ branchId: idSchema, date: isoDateSchema });

export const cashCloseSchema = z.object({
  branchId: idSchema,
  date: isoDateSchema,
  openingCash: centsSchema,
  counted: centsSchema,
  note: optionalText(500),
});
export type CashCloseInput = z.input<typeof cashCloseSchema>;

export const cashReopenSchema = z.object({ reason });

export const cashClosingListQuerySchema = paginationQuerySchema.extend({ branchId: idSchema.optional() });

export interface CashClosingDto {
  id: string;
  branch: { id: string; name: string };
  date: string;
  openingCash: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  counted: number;
  difference: number;
  note: string | null;
  closedByName: string | null;
  closedAt: string;
}

export interface CashMovementDto {
  kind: 'PAYMENT' | 'EXPENSE';
  id: string;
  /** Receipt number (payments) or description (expenses). */
  label: string;
  /** Patient name for payments, supplier for expenses. */
  party: string | null;
  method: (typeof PAYMENT_METHODS)[number];
  /** Positive for money in, negative for money out. */
  amount: number;
  at: string;
}

export interface CashDayDto {
  branchId: string;
  date: string;
  /** Suggested opening cash: the counted amount of the last closing before this date. */
  suggestedOpening: number;
  /** Payments per method (money in) and expenses per method (money out). */
  byMethod: { method: (typeof PAYMENT_METHODS)[number]; received: number; spent: number }[];
  cashIn: number;
  cashOut: number;
  movements: CashMovementDto[];
  closing: CashClosingDto | null;
  /** True when the day is in the future (cannot be closed). */
  future: boolean;
}
