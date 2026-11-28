-- Reps the front camera can count must be counted by it. Skips, double unders
-- and skater hops stay self-counted. The list matches app/src/lib/reps.ts.
--
-- This stops tapping through a set. It cannot stop a modified app, because the
-- camera runs on the player's own device.

alter table milestone_templates add column camera boolean not null default false;

update milestone_templates set camera = true
where kind = 'reps' and regexp_replace(name, '^[0-9]+ ', '') in (
  'squats', 'jump squats', 'lunges', 'reverse lunges', 'jumping lunges', 'tuck jumps',
  'push-ups', 'pike push-ups', 'tricep dips', 'sit-ups', 'leg raises', 'jumping jacks',
  'star jumps', 'plank jacks', 'burpees', 'squat thrusts', 'high knees',
  'mountain climbers', 'butt kicks'
);

create function require_camera() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.completed_at is not null and coalesce(new.proof ->> 'source', '') <> 'camera' and exists (
    select 1 from milestone_templates t join season_weeks w on w.id = new.week_id
    where t.plan = (w.week_no - 1) % 4 + 1 and t.day_index = new.day_index
      and t.position = new.position and t.camera and w.kind = 'team'
  ) then
    raise exception 'camera_required';
  end if;
  return new;
end $$;
create trigger exercise_needs_camera before update on exercise_progress
  for each row execute function require_camera();

revoke execute on function require_camera() from public, anon, authenticated;
