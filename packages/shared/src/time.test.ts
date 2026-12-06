import { describe, expect, it } from 'vitest';
import { addDaysIso, ageInYears, eachIsoDate, endOfLocalDayExclusive, localIsoDate, localTime, minutesToTime, startOfLocalDay, timeToMinutes, weekdayOf, zonedTimeToUtc } from './time.js';

const TZ = 'Africa/Algiers'; // UTC+1, no daylight saving time

describe('time helpers', () => {
  it('converts local Algiers time to UTC', () => {
    expect(zonedTimeToUtc('2026-12-06', '10:30', TZ).toISOString()).toBe('2026-12-06T09:30:00.000Z');
    expect(zonedTimeToUtc('2026-07-01', '00:15', TZ).toISOString()).toBe('2026-06-30T23:15:00.000Z');
  });

  it('round-trips local date and time', () => {
    const at = zonedTimeToUtc('2026-12-31', '23:45', TZ);
    expect(localIsoDate(at, TZ)).toBe('2026-12-31');
    expect(localTime(at, TZ)).toBe('23:45');
  });

  it('computes local day bounds', () => {
    expect(startOfLocalDay('2026-12-06', TZ).toISOString()).toBe('2026-12-05T23:00:00.000Z');
    expect(endOfLocalDayExclusive('2026-12-06', TZ).toISOString()).toBe('2026-12-06T23:00:00.000Z');
  });

  it('handles DST zones correctly', () => {
    // Paris switches to UTC+2 on 29 March 2026.
    expect(zonedTimeToUtc('2026-03-30', '09:00', 'Europe/Paris').toISOString()).toBe('2026-03-30T07:00:00.000Z');
    expect(zonedTimeToUtc('2026-03-27', '09:00', 'Europe/Paris').toISOString()).toBe('2026-03-27T08:00:00.000Z');
  });

  it('knows the weekday of a date', () => {
    expect(weekdayOf('2026-12-05')).toBe('sat');
    expect(weekdayOf('2026-12-11')).toBe('fri');
  });

  it('does date and time arithmetic', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(eachIsoDate('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    expect(timeToMinutes('08:30')).toBe(510);
    expect(minutesToTime(510)).toBe('08:30');
  });

  it('computes ages', () => {
    expect(ageInYears('2000-12-06', '2026-12-06')).toBe(26);
    expect(ageInYears('2000-12-07', '2026-12-06')).toBe(25);
  });
});
