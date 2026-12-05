/**
 * Timezone helpers. Dates entered by users (YYYY-MM-DD) refer to the clinic's
 * local calendar (Africa/Algiers); the database stores UTC instants.
 */
function offsetMinutes(instant: Date, timeZone: string): number {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(instant)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = part?.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** UTC instant at which the given local calendar day starts in `timeZone`. */
export function startOfLocalDay(isoDate: string, timeZone: string): Date {
  const [y, mo, d] = isoDate.split('-').map(Number) as [number, number, number];
  const utcGuess = new Date(Date.UTC(y, mo - 1, d));
  return new Date(utcGuess.getTime() - offsetMinutes(utcGuess, timeZone) * 60_000);
}

/** UTC instant at which the day after `isoDate` starts (exclusive upper bound). */
export function endOfLocalDayExclusive(isoDate: string, timeZone: string): Date {
  const [y, mo, d] = isoDate.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, mo - 1, d + 1));
  return startOfLocalDay(next.toISOString().slice(0, 10), timeZone);
}

/** Local calendar date (YYYY-MM-DD) of an instant in `timeZone`. */
export function localIsoDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

export function eachIsoDate(from: string, to: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}
