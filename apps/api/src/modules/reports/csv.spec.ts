import { describe, expect, it } from 'vitest';
import { csvFormat, formatCell, toCsv } from './csv.js';
import { agingBucket, median } from './reports.service.js';

describe('csv', () => {
  const fr = csvFormat('fr');
  const en = csvFormat('en');

  it('formats amounts and rates per locale without floating point', () => {
    expect(formatCell({ amount: 123_450 }, fr)).toBe('1234,50');
    expect(formatCell({ amount: -5 }, en)).toBe('-0.05');
    expect(formatCell({ rate: 0.1234 }, fr)).toBe('12,3');
    expect(formatCell({ rate: null }, fr)).toBe('');
  });

  it('quotes separators and neutralises formulas', () => {
    expect(formatCell('Dupont; Ali', fr)).toBe('"Dupont; Ali"');
    expect(formatCell('say "hi"', en)).toBe('"say ""hi"""');
    expect(formatCell('=HYPERLINK("x")', fr)).toBe('"\'=HYPERLINK(""x"")"');
    expect(formatCell('+213550', fr)).toBe("'+213550");
    expect(formatCell(-12, fr)).toBe('-12');
  });

  it('writes a BOM and CRLF lines', () => {
    const out = toCsv(['a', 'b'], [[1, 'x']], fr);
    expect(out).toBe('\uFEFFa;b\r\n1;x\r\n');
  });
});

describe('report helpers', () => {
  it('computes medians', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('ages outstanding invoices by issue date', () => {
    expect(agingBucket('2027-01-01', '2027-01-31')).toBe('d0_30');
    expect(agingBucket('2027-01-01', '2027-02-01')).toBe('d31_60');
    expect(agingBucket('2027-01-01', '2027-03-15')).toBe('d61_90');
    expect(agingBucket('2026-06-01', '2027-03-15')).toBe('d90_plus');
  });
});
