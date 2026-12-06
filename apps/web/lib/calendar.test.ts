import { DEFAULT_WORKING_HOURS } from '@dentclinic/shared';
import { describe, expect, it } from 'vitest';
import { closedIntervals, gridBounds, layoutLanes, weekStart } from './calendar';

describe('calendar helpers', () => {
  it('starts weeks on Saturday', () => {
    expect(weekStart('2026-12-05')).toBe('2026-12-05'); // Saturday
    expect(weekStart('2026-12-07')).toBe('2026-12-05'); // Monday
    expect(weekStart('2026-12-11')).toBe('2026-12-05'); // Friday
  });

  it('places overlapping events in side-by-side lanes', () => {
    const lanes = layoutLanes([
      { id: 'a', startTime: '09:00', endTime: '09:30' },
      { id: 'b', startTime: '09:00', endTime: '10:00' },
      { id: 'c', startTime: '09:30', endTime: '10:00' },
      { id: 'd', startTime: '11:00', endTime: '11:30' },
    ]);
    expect(lanes.get('b')).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get('a')).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get('c')).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get('d')).toEqual({ lane: 0, lanes: 1 });
  });

  it('derives grid hours from opening hours and widens for outliers', () => {
    const sun = '2026-12-06';
    const open = DEFAULT_WORKING_HOURS.sun;
    const base = gridBounds([sun], DEFAULT_WORKING_HOURS, []);
    expect(base.start).toBeLessThanOrEqual(Number(open.start.slice(0, 2)) * 60);
    const wide = gridBounds([sun], DEFAULT_WORKING_HOURS, [{ id: 'x', startTime: '06:30', endTime: '07:00' }]);
    expect(wide.start).toBe(6 * 60);
  });

  it('shades a closed day entirely', () => {
    const friday = '2026-12-11';
    if (!DEFAULT_WORKING_HOURS.fri.open) expect(closedIntervals(friday, DEFAULT_WORKING_HOURS, 480, 1080)).toEqual([[480, 1080]]);
    expect(closedIntervals('2026-12-06', undefined, 480, 1080)).toEqual([]);
  });
});
