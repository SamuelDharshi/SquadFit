import { checkDay, mergeDay, type DayInput } from '../_shared/activity.ts';
import { HttpError, admin, serve } from '../_shared/http.ts';

serve(async ({ db, userId, body }) => {
  const days = body.days as DayInput[];
  if (!Array.isArray(days) || days.length === 0 || days.length > 15) {
    throw new HttpError(400, 'invalid_days');
  }

  const now = new Date();
  const saved: string[] = [];
  const flagged: string[] = [];
  const rejected: string[] = [];

  for (const day of days) {
    const check = checkDay(day, now);
    if (check === 'invalid') {
      rejected.push(String(day?.date));
      continue;
    }
    if (check === 'flagged') {
      // Recorded for review, never saved as activity.
      await admin()
        .from('activity_flags')
        .insert({ user_id: userId, date: day.date, steps: day.steps });
      flagged.push(day.date);
      continue;
    }
    const { data: existing, error: readError } = await db
      .from('daily_activity')
      .select('date, steps, workouts, source')
      .eq('user_id', userId)
      .eq('date', day.date)
      .maybeSingle();
    if (readError) throw readError;
    const { date, steps, workouts, source } = mergeDay(existing ?? undefined, day);
    const { error } = await db
      .from('daily_activity')
      .upsert(
        { user_id: userId, date, steps, workouts, source, updated_at: now.toISOString() },
        { onConflict: 'user_id,date' },
      );
    if (error) throw error;
    saved.push(date);
  }

  return { saved, flagged, rejected };
});
