import { DEFAULT_WORKING_HOURS, weekdayOf, zonedTimeToUtc } from '@dentclinic/shared';
import { describe, expect, it } from 'vitest';
import { findFreeSlots, type SlotQuery } from './availability.js';

const TZ = 'Africa/Algiers';
// 2026-12-06 is a Sunday.
const base: SlotQuery = {
  workingHours: DEFAULT_WORKING_HOURS,
  timezone: TZ,
  fromDate: '2026-12-06',
  toDate: '2026-12-06',
  durationMinutes: 30,
  practitionerIds: ['p1'],
  busy: [],
  now: zonedTimeToUtc('2026-12-05', '20:00', TZ),
  leadMinutes: 60,
  limit: 100,
  maxPerDay: 100,
};

describe('findFreeSlots', () => {
  it('maps ISO dates to Algerian weekdays', () => {
    expect(weekdayOf('2026-12-06')).toBe('sun');
    expect(weekdayOf('2026-12-11')).toBe('fri');
  });

  it('fills opening hours on a 30-minute grid, ending before closing', () => {
    const slots = findFreeSlots(base);
    expect(slots[0]).toMatchObject({ date: '2026-12-06', startTime: '08:00', practitionerId: 'p1' });
    expect(slots.at(-1)?.startTime).toBe('16:30');
    expect(slots).toHaveLength(18);
    expect(slots[0]!.startAt.toISOString()).toBe('2026-12-06T07:00:00.000Z');
  });

  it('skips closed days (Friday) and respects the lead time', () => {
    expect(findFreeSlots({ ...base, fromDate: '2026-12-11', toDate: '2026-12-11' })).toEqual([]);
    const slots = findFreeSlots({ ...base, now: zonedTimeToUtc('2026-12-06', '09:10', TZ) });
    expect(slots[0]?.startTime).toBe('10:30');
  });

  it('avoids practitioner and patient conflicts and falls back to another practitioner', () => {
    const busy = [
      { practitionerId: 'p1', startAt: zonedTimeToUtc('2026-12-06', '08:00', TZ), endAt: zonedTimeToUtc('2026-12-06', '09:00', TZ) },
      { practitionerId: 'p2', startAt: zonedTimeToUtc('2026-12-06', '08:00', TZ), endAt: zonedTimeToUtc('2026-12-06', '08:30', TZ) },
      { practitionerId: null, startAt: zonedTimeToUtc('2026-12-06', '09:15', TZ), endAt: zonedTimeToUtc('2026-12-06', '09:45', TZ) },
    ];
    const slots = findFreeSlots({ ...base, practitionerIds: ['p1', 'p2'], busy, limit: 3 });
    expect(slots.map((s) => [s.startTime, s.practitionerId])).toEqual([
      ['08:30', 'p2'],
      ['10:00', 'p1'],
      ['10:30', 'p1'],
    ]);
  });

  it('filters by part of day and caps results per day', () => {
    const afternoon = findFreeSlots({ ...base, partOfDay: 'afternoon' });
    expect(afternoon[0]?.startTime).toBe('13:00');
    const capped = findFreeSlots({ ...base, fromDate: '2026-12-06', toDate: '2026-12-08', maxPerDay: 2, durationMinutes: 60 });
    expect(capped.map((s) => `${s.date} ${s.startTime}`)).toEqual(['2026-12-06 08:00', '2026-12-06 08:30', '2026-12-07 08:00', '2026-12-07 08:30', '2026-12-08 08:00', '2026-12-08 08:30']);
  });
});
