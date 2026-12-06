import { addDaysIso, minutesToTime, timeToMinutes, weekdayOf, zonedTimeToUtc, type WorkingHours } from '@dentclinic/shared';

export interface BusyInterval {
  /** null = applies to every practitioner (e.g. the patient's own appointments). */
  practitionerId: string | null;
  startAt: Date;
  endAt: Date;
}

export interface FreeSlot {
  date: string;
  startTime: string;
  practitionerId: string;
  startAt: Date;
}

export interface SlotQuery {
  workingHours: WorkingHours;
  timezone: string;
  fromDate: string;
  toDate: string;
  durationMinutes: number;
  practitionerIds: string[];
  busy: BusyInterval[];
  now: Date;
  /** Earliest bookable time, measured from now. */
  leadMinutes: number;
  partOfDay?: 'morning' | 'afternoon';
  /** Slot grid; defaults to 30 minutes, or 15 for short appointments. */
  stepMinutes?: number;
  limit: number;
  maxPerDay: number;
}

/**
 * Free appointment slots within the clinic's opening hours: each slot fits entirely before
 * closing time and overlaps no busy interval of the practitioner (or of the patient).
 * Slots are returned chronologically; for each start time the first free practitioner is used.
 */
export function findFreeSlots(q: SlotQuery): FreeSlot[] {
  const step = q.stepMinutes ?? (q.durationMinutes < 30 ? 15 : 30);
  const earliest = q.now.getTime() + q.leadMinutes * 60_000;
  const out: FreeSlot[] = [];
  for (let date = q.fromDate; date <= q.toDate && out.length < q.limit; date = addDaysIso(date, 1)) {
    const day = q.workingHours[weekdayOf(date)];
    if (!day?.open) continue;
    let open = timeToMinutes(day.start);
    let close = timeToMinutes(day.end);
    if (q.partOfDay === 'morning') close = Math.min(close, 12 * 60);
    if (q.partOfDay === 'afternoon') open = Math.max(open, 13 * 60);
    let perDay = 0;
    for (let t = open; t + q.durationMinutes <= close && perDay < q.maxPerDay && out.length < q.limit; t += step) {
      const startAt = zonedTimeToUtc(date, minutesToTime(t), q.timezone);
      if (startAt.getTime() < earliest) continue;
      const endAt = new Date(startAt.getTime() + q.durationMinutes * 60_000);
      const overlaps = (b: BusyInterval) => b.startAt < endAt && b.endAt > startAt;
      if (q.busy.some((b) => b.practitionerId === null && overlaps(b))) continue;
      const practitionerId = q.practitionerIds.find((p) => !q.busy.some((b) => b.practitionerId === p && overlaps(b)));
      if (!practitionerId) continue;
      out.push({ date, startTime: minutesToTime(t), practitionerId, startAt });
      perDay++;
    }
  }
  return out;
}
