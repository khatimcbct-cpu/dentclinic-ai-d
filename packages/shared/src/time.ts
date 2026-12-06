/**
 * Timezone helpers shared by the API and the web front-end.
 * Users work with the clinic's local calendar (Africa/Algiers); the database stores UTC instants.
 */
import type { Weekday } from './schemas/settings.js';

function offsetMinutes(instant: Date, timeZone: string): number {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(instant)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = part?.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** UTC instant of a local date + time (HH:MM) in `timeZone`. */
export function zonedTimeToUtc(isoDate: string, time: string, timeZone: string): Date {
  const [y, mo, d] = isoDate.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const first = new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60_000);
  // Re-evaluate the offset at the computed instant (handles offset changes).
  return new Date(guess.getTime() - offsetMinutes(first, timeZone) * 60_000);
}

/** UTC instant at which the given local calendar day starts in `timeZone`. */
export function startOfLocalDay(isoDate: string, timeZone: string): Date {
  return zonedTimeToUtc(isoDate, '00:00', timeZone);
}

/** UTC instant at which the day after `isoDate` starts (exclusive upper bound). */
export function endOfLocalDayExclusive(isoDate: string, timeZone: string): Date {
  return startOfLocalDay(addDaysIso(isoDate, 1), timeZone);
}

/** Local calendar date (YYYY-MM-DD) of an instant in `timeZone`. */
export function localIsoDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/** Local wall-clock time (HH:MM, 24 h) of an instant in `timeZone`. */
export function localTime(instant: Date, timeZone: string): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function eachIsoDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let cur = from; cur <= to; cur = addDaysIso(cur, 1)) out.push(cur);
  return out;
}

const WEEKDAY_BY_UTC_DAY: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Weekday key of a calendar date (no timezone involved). */
export function weekdayOf(isoDate: string): Weekday {
  return WEEKDAY_BY_UTC_DAY[new Date(`${isoDate}T00:00:00Z`).getUTCDay()]!;
}

/** Minutes since midnight for HH:MM. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Whole years between a date of birth and a reference date (both YYYY-MM-DD). */
export function ageInYears(dateOfBirth: string, onDate: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
