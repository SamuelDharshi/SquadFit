/** Validation and merge rules for daily activity. Pure, so it can be unit-tested. */

export const MAX_DAILY_STEPS = 40_000;
export const MAX_DAILY_WORKOUTS = 10;
const MAX_AGE_DAYS = 14;

export type ActivitySource = 'health_connect' | 'manual';

export interface DayInput {
  date: string;
  steps: number;
  workouts: number;
  source: ActivitySource;
}

export type DayCheck = 'ok' | 'flagged' | 'invalid';

export function checkDay(day: DayInput, now: Date): DayCheck {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day?.date ?? '')) return 'invalid';
  const time = Date.parse(`${day.date}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== day.date) return 'invalid';
  const ageDays = (now.getTime() - time) / 86_400_000;
  // -1 allows a device whose local date is ahead of UTC.
  if (ageDays < -1 || ageDays > MAX_AGE_DAYS + 1) return 'invalid';
  if (!Number.isInteger(day.steps) || day.steps < 0) return 'invalid';
  if (!Number.isInteger(day.workouts) || day.workouts < 0) return 'invalid';
  if (day.workouts > MAX_DAILY_WORKOUTS) return 'invalid';
  if (day.source !== 'health_connect' && day.source !== 'manual') return 'invalid';
  // Steps are never typed in by hand: manual entries are workouts only.
  if (day.source === 'manual' && day.steps !== 0) return 'invalid';
  if (day.steps > MAX_DAILY_STEPS) return 'flagged';
  return 'ok';
}

/**
 * Health Connect reports totals, so its steps replace ours. A manual log adds
 * workouts on top. A later sync must not erase manually logged workouts.
 */
export function mergeDay(existing: DayInput | undefined, incoming: DayInput): DayInput {
  if (!existing) return incoming;
  if (incoming.source === 'manual') {
    return {
      ...existing,
      workouts: Math.min(MAX_DAILY_WORKOUTS, existing.workouts + incoming.workouts),
    };
  }
  return { ...incoming, workouts: Math.max(existing.workouts, incoming.workouts) };
}
