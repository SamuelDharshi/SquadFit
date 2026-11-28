-- A demo week used to stay "current" for ever. It now gives way to the normal week
-- one hour after its rest day begins, which leaves time to settle and claim.
create or replace function current_season_week() returns season_weeks
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks;
  sunday timestamp;
begin
  select * into w from season_weeks
  where effort_scale < 1 and starts_at <= clock_timestamp()
  order by starts_at desc, id desc limit 1;
  if w.id is not null
     and clock_timestamp() < w.starts_at + make_interval(secs => 6 * w.day_seconds) + interval '1 hour' then
    return w;
  end if;

  select * into w from season_weeks
  where effort_scale = 1 and starts_at <= clock_timestamp()
  order by starts_at desc, id desc limit 1;
  -- 6 milestone days plus one rest day.
  if w.id is not null and season_day(w) < 7 then return w; end if;

  perform pg_advisory_xact_lock(hashtext('season_week'));
  select * into w from season_weeks
  where effort_scale = 1 and starts_at <= clock_timestamp()
  order by starts_at desc, id desc limit 1;
  if w.id is not null and season_day(w) < 7 then return w; end if;

  sunday := date_trunc('day', clock_timestamp() at time zone 'Asia/Kolkata');
  sunday := sunday - make_interval(days => extract(dow from sunday)::int);
  insert into season_weeks (starts_at) values (sunday at time zone 'Asia/Kolkata') returning * into w;
  return w;
end $$;
