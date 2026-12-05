import { describe, expect, it } from 'vitest';
import { addDays, formatDate, formatDateTime, formatDzd, formatIsoDay, formatPhone, presetRange, todayIso } from './format';

describe('format', () => {
  it('formats dates as DD/MM/YYYY in Africa/Algiers', () => {
    expect(formatDate('2026-12-04T23:30:00Z')).toBe('05/12/2026');
    expect(formatDateTime('2026-12-05T13:05:00Z')).toBe('05/12/2026 14:05');
    expect(formatIsoDay('2026-03-09')).toBe('09/03');
  });

  it('formats DZD amounts with Western digits in every language', () => {
    expect(formatDzd(12500, 'fr')).toMatch(/^12\s500,00 DA$/);
    expect(formatDzd(12500, 'ar')).toMatch(/12.500.00 د\.ج$/);
    expect(formatDzd(12500, 'ar')).not.toMatch(/[٠-٩]/);
  });

  it('formats Algerian phone numbers', () => {
    expect(formatPhone('+213550123456')).toBe('0550 12 34 56');
    expect(formatPhone(null)).toBe('—');
  });

  it('computes date presets in the clinic timezone', () => {
    const now = new Date('2026-12-04T23:30:00Z'); // already 5 Dec in Algiers
    expect(todayIso(now)).toBe('2026-12-05');
    expect(presetRange('last7', now)).toEqual({ from: '2026-11-29', to: '2026-12-05' });
    expect(presetRange('thisMonth', now)).toEqual({ from: '2026-12-01', to: '2026-12-05' });
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
