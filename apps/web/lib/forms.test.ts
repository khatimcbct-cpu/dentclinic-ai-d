import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { fromLocalInput, toLocalInput, zodIssues } from './forms';

describe('form helpers', () => {
  it('round-trips datetime-local values in the browser time zone', () => {
    const iso = new Date(2027, 0, 15, 9, 30).toISOString();
    expect(toLocalInput(iso)).toBe('2027-01-15T09:30');
    expect(fromLocalInput('2027-01-15T09:30')).toBe(iso);
    expect(fromLocalInput('')).toBe('');
    expect(fromLocalInput('not a date')).toBe('');
  });

  it('keeps the first message per field path', () => {
    const schema = z.object({ a: z.string().min(2, 'errors.a'), b: z.object({ c: z.number({ message: 'errors.c' }) }) });
    const r = schema.safeParse({ a: 'x', b: { c: 'y' } });
    expect(r.success).toBe(false);
    if (!r.success) expect(zodIssues(r.error)).toEqual({ a: 'errors.a', 'b.c': 'errors.c' });
  });
});
