import { WEEKDAYS, addDaysIso, timeToMinutes, weekdayOf, type WorkingHours } from '@dentclinic/shared';

/** Weeks start on Saturday, as on Algerian calendars (weekend: Friday–Saturday). */
export function weekStart(isoDate: string): string {
  return addDaysIso(isoDate, -WEEKDAYS.indexOf(weekdayOf(isoDate)));
}

export interface TimedItem {
  id: string;
  startTime: string;
  endTime: string;
}

/**
 * Assigns side-by-side lanes to overlapping events (e.g. a cancelled appointment
 * shown next to its replacement). Returns lane index and lane count per item.
 */
export function layoutLanes<T extends TimedItem>(items: T[]): Map<string, { lane: number; lanes: number }> {
  const sorted = [...items].sort((a, b) => a.startTime.localeCompare(b.startTime) || b.endTime.localeCompare(a.endTime));
  const result = new Map<string, { lane: number; lanes: number }>();
  let group: { id: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const g of group) result.set(g.id, { lane: g.lane, lanes: laneEnds.length });
    group = [];
    laneEnds = [];
  };
  for (const item of sorted) {
    const start = timeToMinutes(item.startTime);
    const end = timeToMinutes(item.endTime);
    if (start >= groupEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else laneEnds[lane] = end;
    group.push({ id: item.id, lane });
    groupEnd = Math.max(groupEnd, end);
  }
  flush();
  return result;
}

/**
 * Visible hours of a time grid: the opening hours of the displayed days, widened to
 * show any appointment booked outside them, rounded to whole hours.
 */
export function gridBounds(dates: string[], hours: WorkingHours | undefined, items: TimedItem[]): { start: number; end: number } {
  let start = Infinity;
  let end = -Infinity;
  for (const d of dates) {
    const day = hours?.[weekdayOf(d)];
    if (day?.open) {
      start = Math.min(start, timeToMinutes(day.start));
      end = Math.max(end, timeToMinutes(day.end));
    }
  }
  if (start === Infinity) {
    start = 8 * 60;
    end = 17 * 60;
  }
  for (const i of items) {
    start = Math.min(start, timeToMinutes(i.startTime));
    end = Math.max(end, timeToMinutes(i.endTime));
  }
  return { start: Math.floor(start / 60) * 60, end: Math.min(24 * 60, Math.ceil(end / 60) * 60) };
}

/** Closed intervals (minutes) of a day within [start, end), for shading. */
export function closedIntervals(isoDate: string, hours: WorkingHours | undefined, start: number, end: number): [number, number][] {
  const day = hours?.[weekdayOf(isoDate)];
  if (!day) return [];
  if (!day.open) return [[start, end]];
  const out: [number, number][] = [];
  const open = timeToMinutes(day.start);
  const close = timeToMinutes(day.end);
  if (open > start) out.push([start, Math.min(open, end)]);
  if (close < end) out.push([Math.max(close, start), end]);
  return out;
}
