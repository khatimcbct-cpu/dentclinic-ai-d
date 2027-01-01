import { describe, expect, it } from 'vitest';
import { centsToDecimalString, decimalToCents, formatAmount, invoiceTotals, lineTotal, parseAmount, paymentState } from './money.js';
import { cashCloseSchema, invoiceSchema, paymentListQuerySchema, paymentSchema, treatmentSchema } from './schemas/finance.js';
import { reportExportQuerySchema, reportQuerySchema } from './schemas/reports.js';

const id = '0190a5b0-0000-7000-8000-000000000001';

describe('money', () => {
  it('parses typed amounts into centimes without floating point', () => {
    expect(parseAmount('1500')).toBe(150_000);
    expect(parseAmount('1 500,50')).toBe(150_050);
    expect(parseAmount('1\u202f500,5 DA')).toBe(150_050);
    expect(parseAmount('1.500,25')).toBe(150_025);
    expect(parseAmount('1,500.25')).toBe(150_025);
    expect(parseAmount('0.1')).toBe(10);
    expect(parseAmount(0.1 + 0.2)).toBe(30); // floating-point noise is not a third decimal
    expect(parseAmount(1.005)).toBeNull(); // a real third decimal is rejected, not rounded
    expect(parseAmount(19.99)).toBe(1999);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('99999999999')).toBeNull();
  });

  it('round-trips DECIMAL values exactly', () => {
    expect(decimalToCents('1234.5')).toBe(123_450);
    expect(decimalToCents('0.07')).toBe(7);
    expect(decimalToCents('-12.30')).toBe(-1230);
    expect(centsToDecimalString(123_450)).toBe('1234.50');
    expect(centsToDecimalString(7)).toBe('0.07');
    expect(centsToDecimalString(-1230)).toBe('-12.30');
    for (const c of [0, 1, 99, 100, 101, 999_999_999_999]) expect(decimalToCents(centsToDecimalString(c))).toBe(c);
  });

  it('computes totals and payment states', () => {
    expect(lineTotal({ quantity: 3, unitPrice: 333_33, discount: 99 })).toBe(99_900);
    expect(invoiceTotals([{ quantity: 2, unitPrice: 5000_00, discount: 0 }, { quantity: 1, unitPrice: 1500_00, discount: 500_00 }], 1000_00)).toEqual({
      subtotal: 11_000_00,
      discount: 1000_00,
      total: 10_000_00,
    });
    expect(paymentState(1000, 0)).toBe('UNPAID');
    expect(paymentState(1000, 400)).toBe('PARTIAL');
    expect(paymentState(1000, 1000)).toBe('PAID');
    expect(paymentState(0, 0)).toBe('PAID');
  });

  it('formats for each language', () => {
    expect(formatAmount(150_050, 'en')).toBe('1,500.50 DZD');
    expect(formatAmount(150_050, 'fr')).toMatch(/^1\s500,50 DA$/u);
    expect(formatAmount(150_050, 'ar')).toContain('د.ج');
  });
});

describe('finance schemas', () => {
  const base = { patientId: id, branchId: id, lines: [{ description: 'Détartrage', quantity: 1, unitPrice: 3000_00 }] };

  it('accepts a valid invoice and applies defaults', () => {
    const r = invoiceSchema.parse(base);
    expect(r.discount).toBe(0);
    expect(r.issue).toBe(false);
    expect(r.lines[0]?.discount).toBe(0);
    expect(r.practitionerId).toBeNull();
  });

  it('rejects empty invoices, fractional centimes and excessive discounts', () => {
    expect(invoiceSchema.safeParse({ ...base, lines: [] }).error?.issues[0]?.message).toBe('errors.invoiceEmpty');
    expect(invoiceSchema.safeParse({ ...base, lines: [{ description: 'x', quantity: 1, unitPrice: 10.5 }] }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, discount: 3000_01 }).error?.issues[0]?.message).toBe('errors.discountTooHigh');
    expect(
      invoiceSchema.safeParse({ ...base, lines: [{ description: 'x', quantity: 2, unitPrice: 100, discount: 201 }] }).error?.issues[0]?.message,
    ).toBe('errors.discountTooHigh');
  });

  it('requires a positive payment amount', () => {
    expect(paymentSchema.safeParse({ invoiceId: id, amount: 0, method: 'CASH' }).error?.issues[0]?.message).toBe('errors.amountPositive');
    expect(paymentSchema.parse({ invoiceId: id, amount: 100, method: 'EDAHABIA', paidAt: '' }).paidAt).toBeUndefined();
    expect(paymentSchema.safeParse({ invoiceId: id, amount: 100, method: 'PAYPAL' }).success).toBe(false);
  });

  it('parses query flags strictly', () => {
    expect(paymentListQuerySchema.parse({ includeVoided: 'false' }).includeVoided).toBe(false);
    expect(paymentListQuerySchema.parse({ includeVoided: 'true' }).includeVoided).toBe(true);
  });

  it('normalises treatment codes and validates cash closings', () => {
    expect(treatmentSchema.parse({ code: 'det-01', name: 'Détartrage', price: 300000 }).code).toBe('DET-01');
    expect(treatmentSchema.parse({ code: '', name: 'X', price: 0 }).code).toBeNull();
    expect(cashCloseSchema.safeParse({ branchId: id, date: '2027-01-10', openingCash: -1, counted: 0 }).success).toBe(false);
  });

  it('validates report ranges', () => {
    expect(reportQuerySchema.safeParse({ from: '2027-02-01', to: '2027-01-01' }).success).toBe(false);
    expect(reportQuerySchema.parse({ from: '2027-01-01', to: '2027-01-31' }).granularity).toBe('day');
    expect(reportExportQuerySchema.safeParse({ dataset: 'secrets', from: '2027-01-01', to: '2027-01-31' }).success).toBe(false);
  });
});
