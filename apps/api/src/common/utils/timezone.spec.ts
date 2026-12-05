import { eachIsoDate, endOfLocalDayExclusive, localIsoDate, startOfLocalDay } from './timezone.js';

describe('timezone helpers (Africa/Algiers, UTC+1, no DST)', () => {
  const tz = 'Africa/Algiers';

  it('computes local day boundaries in UTC', () => {
    expect(startOfLocalDay('2026-12-05', tz).toISOString()).toBe('2026-12-04T23:00:00.000Z');
    expect(endOfLocalDayExclusive('2026-12-05', tz).toISOString()).toBe('2026-12-05T23:00:00.000Z');
    expect(startOfLocalDay('2026-07-01', tz).toISOString()).toBe('2026-06-30T23:00:00.000Z');
  });

  it('handles month and year ends', () => {
    expect(endOfLocalDayExclusive('2026-12-31', tz).toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });

  it('maps an instant to the local calendar date', () => {
    expect(localIsoDate(new Date('2026-12-04T23:30:00Z'), tz)).toBe('2026-12-05');
    expect(localIsoDate(new Date('2026-12-04T22:30:00Z'), tz)).toBe('2026-12-04');
  });

  it('enumerates dates inclusively', () => {
    expect(eachIsoDate('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });
});
