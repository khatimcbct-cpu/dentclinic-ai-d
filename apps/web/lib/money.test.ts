import { describe, expect, it } from 'vitest';
import { rangeDays, reportPreset } from '../components/reports/use-report';
import { centsToInput, formatCents, inputToCents } from './money';

describe('amount inputs', () => {
  it('round-trips centimes through the input format', () => {
    expect(centsToInput(250_000)).toBe('2500');
    expect(centsToInput(250_050)).toBe('2500,50');
    expect(centsToInput(5)).toBe('0,05');
    expect(centsToInput(0)).toBe('0');
    expect(centsToInput(0, true)).toBe('');
    expect(centsToInput(null)).toBe('');
    for (const c of [1, 99, 100, 123_456, 99_999_999]) expect(inputToCents(centsToInput(c))).toBe(c);
  });

  it('parses what staff type and flags invalid amounts', () => {
    expect(inputToCents('')).toBe(0);
    expect(inputToCents('1 500,50')).toBe(150_050);
    expect(inputToCents('1500.5')).toBe(150_050);
    expect(inputToCents('1.500,25')).toBe(150_025);
    expect(inputToCents('1,500.25')).toBe(150_025);
    // Ambiguous (thousands or 3 decimals?) or malformed: rejected, the user retypes.
    for (const bad of ['12,345', '1,005', 'abc', '1.2.3', '-5']) expect(Number.isNaN(inputToCents(bad)), bad).toBe(true);
  });

  it('formats in dinars per language', () => {
    expect(formatCents(1_250_000, 'fr').replace(/\s/g, ' ')).toBe('12 500,00 DA');
    expect(formatCents(1_250_000, 'en')).toBe('12,500.00 DA');
    expect(formatCents(1_250_000, 'ar')).toContain('د.ج');
  });
});

describe('report periods', () => {
  it('computes presets in the clinic calendar', () => {
    expect(reportPreset('thisMonth', '2027-03-15')).toEqual({ from: '2027-03-01', to: '2027-03-15', granularity: 'day' });
    expect(reportPreset('lastMonth', '2027-03-15')).toEqual({ from: '2027-02-01', to: '2027-02-28', granularity: 'day' });
    expect(reportPreset('lastMonth', '2027-01-10')).toEqual({ from: '2026-12-01', to: '2026-12-31', granularity: 'day' });
    expect(reportPreset('last30', '2027-03-15').from).toBe('2027-02-14');
    expect(reportPreset('thisYear', '2027-03-15')).toEqual({ from: '2027-01-01', to: '2027-03-15', granularity: 'month' });
    expect(reportPreset('last12', '2027-03-15')).toEqual({ from: '2026-04-01', to: '2027-03-15', granularity: 'month' });
    expect(reportPreset('last12', '2027-12-15').from).toBe('2027-01-01');
  });

  it('counts days inclusively', () => {
    expect(rangeDays('2027-01-01', '2027-01-01')).toBe(1);
    expect(rangeDays('2027-01-01', '2027-12-31')).toBe(365);
    expect(rangeDays('2028-01-01', '2028-12-31')).toBe(366);
  });
});
