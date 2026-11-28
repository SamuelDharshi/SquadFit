-- v2: daily milestones and the global scoreboard.
--
-- A season week has 6 milestone days (index 0..5, Sunday..Friday) and then rest
-- (index 6+), when it can be settled. Real weeks use 86400-second days starting
-- Sunday 00:00 IST. Demo weeks use short days and scaled-down targets.

create type exercise_kind as enum ('run', 'hold', 'reps');

create table milestone_templates (
  day_index int not null check (day_index between 0 and 5),
  position int not null check (position between 1 and 5),
  theme text not null,
  name text not null,
  kind exercise_kind not null,
  target_reps int,
  target_seconds int,
  target_meters int,
  primary key (day_index, position),
  check (
    (kind = 'reps' and target_reps > 0)
    or (kind = 'hold' and target_seconds > 0)
    or (kind = 'run' and (target_meters > 0 or target_seconds > 0))
  )
);

insert into milestone_templates (day_index, theme, position, name, kind, target_reps, target_seconds, target_meters) values
  (0, 'Cardio', 1, 'Run 2 km', 'run', null, null, 2000),
  (0, 'Cardio', 2, 'Jog 10 min', 'run', null, 600, null),
  (0, 'Cardio', 3, '50 jumping jacks', 'reps', 50, null, null),
  (0, 'Cardio', 4, '20 squats', 'reps', 20, null, null),
  (0, 'Cardio', 5, '30 s plank', 'hold', null, 30, null),
  (1, 'Calisthenics', 1, '15 push-ups', 'reps', 15, null, null),
  (1, 'Calisthenics', 2, '20 squats', 'reps', 20, null, null),
  (1, 'Calisthenics', 3, '10 burpees', 'reps', 10, null, null),
  (1, 'Calisthenics', 4, '20 lunges', 'reps', 20, null, null),
  (1, 'Calisthenics', 5, '45 s plank', 'hold', null, 45, null),
  (2, 'Jump day', 1, '100 skips', 'reps', 100, null, null),
  (2, 'Jump day', 2, '30 jump squats', 'reps', 30, null, null),
  (2, 'Jump day', 3, '50 jumping jacks', 'reps', 50, null, null),
  (2, 'Jump day', 4, '20 high knees', 'reps', 20, null, null),
  (2, 'Jump day', 5, 'Jog 5 min', 'run', null, 300, null),
  (3, 'Cardio', 1, 'Run 2.5 km', 'run', null, null, 2500),
  (3, 'Cardio', 2, '30 mountain climbers', 'reps', 30, null, null),
  (3, 'Cardio', 3, '15 burpees', 'reps', 15, null, null),
  (3, 'Cardio', 4, '20 squats', 'reps', 20, null, null),
  (3, 'Cardio', 5, '45 s plank', 'hold', null, 45, null),
  (4, 'Calisthenics', 1, '20 push-ups', 'reps', 20, null, null),
  (4, 'Calisthenics', 2, '10 tricep dips', 'reps', 10, null, null),
  (4, 'Calisthenics', 3, '30 lunges', 'reps', 30, null, null),
  (4, 'Calisthenics', 4, '20 sit-ups', 'reps', 20, null, null),
  (4, 'Calisthenics', 5, '60 s plank', 'hold', null, 60, null),
  (5, 'Mixed', 1, 'Jog 15 min', 'run', null, 900, null),
  (5, 'Mixed', 2, '20 jump squats', 'reps', 20, null, null),
  (5, 'Mixed', 3, '20 push-ups', 'reps', 20, null, null),
  (5, 'Mixed', 4, '20 burpees', 'reps', 20, null, null),
  (5, 'Mixed', 5, '60 s plank', 'hold', null, 60, null);

create table season_weeks (
  id int generated always as identity primary key,
  starts_at timestamptz not null,
  day_seconds int not null default 86400 check (day_seconds >= 60),
  -- 1 for real weeks. Below 1 shortens every target (demo only).
  effort_scale numeric not null default 1 check (effort_scale > 0 and effort_scale <= 1),
  prize_amount numeric(18, 6) not null default 20,
  settled_at timestamptz,
  start_tx text,
  settle_tx text,
  created_at timestamptz not null default now()
);

create table exercise_progress (
  user_id uuid not null references profiles (id) on delete cascade,
  week_id int not null references season_weeks (id) on delete cascade,
  day_index int not null,
  position int not null,
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  proof jsonb,
  primary key (user_id, week_id, day_index, position)
);

create table daily_completions (
  week_id int not null references season_weeks (id) on delete cascade,
  day_index int not null check (day_index between 0 and 5),
  user_id uuid not null references profiles (id) on delete cascade,
  finish_rank int not null,
  points int not null,
  completed_at timestamptz not null default clock_timestamp(),
  tx_signature text,
  primary key (week_id, day_index, user_id),
  unique (week_id, day_index, finish_rank)
);

create table player_week_scores (
  week_id int not null references season_weeks (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  day_points int[] not null default array[0, 0, 0, 0, 0, 0],
  total int not null default 0,
  primary key (week_id, user_id)
);

create table season_winners (
  week_id int not null references season_weeks (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  amount numeric(18, 6) not null,
  claimed_at timestamptz,
  claim_tx text,
  primary key (week_id, user_id)
);

-- One row. demo_mode lets signed-in users start a short demo week.
create table app_settings (
  id boolean primary key default true check (id),
  demo_mode boolean not null default false
);
insert into app_settings default values;

-- Content-free change signal for live leaderboards.
create table season_pings (
  week_id int primary key references season_weeks (id) on delete cascade,
  updated_at timestamptz not null default clock_timestamp()
);

---------------------------------------------------------------- row level security

alter table milestone_templates enable row level security;
alter table season_weeks enable row level security;
alter table exercise_progress enable row level security;
alter table daily_completions enable row level security;
alter table player_week_scores enable row level security;
alter table season_winners enable row level security;
alter table app_settings enable row level security;
alter table season_pings enable row level security;

create policy everyone_reads on milestone_templates for select to authenticated using (true);
create policy everyone_reads on season_weeks for select to authenticated using (true);
create policy everyone_reads on app_settings for select to authenticated using (true);
create policy everyone_reads on season_pings for select to authenticated using (true);
create policy own_rows on exercise_progress for select to authenticated using (user_id = auth.uid());
create policy own_rows on daily_completions for select to authenticated using (user_id = auth.uid());
create policy own_rows on player_week_scores for select to authenticated using (user_id = auth.uid());
create policy own_rows on season_winners for select to authenticated using (user_id = auth.uid());
-- No write policies: every change goes through the functions below.

---------------------------------------------------------------- time

create function season_day(w season_weeks, p_at timestamptz default clock_timestamp()) returns int
language sql stable as $$
  select floor(extract(epoch from (p_at - w.starts_at)) / w.day_seconds)::int;
$$;

-- The week in progress (latest one that has started). A real week is created on
-- demand, starting the last Sunday 00:00 IST, when none covers today.
create function current_season_week() returns season_weeks
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks;
  sunday timestamp;
begin
  select * into w from season_weeks where starts_at <= clock_timestamp() order by starts_at desc, id desc limit 1;
  -- 6 milestone days plus one rest day.
  if w.id is not null and season_day(w) < 7 then return w; end if;
  -- A finished demo week stays visible until another one is started.
  if w.id is not null and w.effort_scale < 1 then return w; end if;

  perform pg_advisory_xact_lock(hashtext('season_week'));
  select * into w from season_weeks where starts_at <= clock_timestamp() order by starts_at desc, id desc limit 1;
  if w.id is not null and season_day(w) < 7 then return w; end if;

  sunday := date_trunc('day', clock_timestamp() at time zone 'Asia/Kolkata');
  sunday := sunday - make_interval(days => extract(dow from sunday)::int);
  insert into season_weeks (starts_at) values (sunday at time zone 'Asia/Kolkata') returning * into w;
  return w;
end $$;

create function start_demo_week(p_day_seconds int default 180, p_effort_scale numeric default 0.05)
returns season_weeks
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not (select demo_mode from app_settings) then raise exception 'demo_mode_off'; end if;
  insert into season_weeks (starts_at, day_seconds, effort_scale)
  values (clock_timestamp(), greatest(60, p_day_seconds), least(1, greatest(0.01, p_effort_scale)))
  returning * into w;
  return w;
end $$;

---------------------------------------------------------------- doing the exercises

-- Seconds the server insists on between start and finish.
create function required_seconds(t milestone_templates, p_scale numeric) returns int
language sql immutable as $$
  select case
    when t.kind = 'reps' then greatest(1, ceil(t.target_reps * p_scale))::int * 2
    when t.kind = 'hold' then greatest(3, ceil(t.target_seconds * p_scale))::int
    -- A demo run is timed in the app; a real one is proven by Health Connect.
    when p_scale < 1 then greatest(3, ceil(coalesce(t.target_seconds, t.target_meters * 0.36) * p_scale))::int
    else 0
  end;
$$;

create function start_exercise(p_position int) returns exercise_progress
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int;
  row_ exercise_progress;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  d := season_day(w);
  if d > 5 then raise exception 'rest_day'; end if;
  if p_position not between 1 and 5 then raise exception 'unknown_exercise'; end if;
  -- Only one exercise can run at a time, so timers cannot be stacked.
  delete from exercise_progress
  where user_id = auth.uid() and week_id = w.id and day_index = d and completed_at is null;
  insert into exercise_progress (user_id, week_id, day_index, position)
  values (auth.uid(), w.id, d, p_position)
  on conflict (user_id, week_id, day_index, position) do nothing
  returning * into row_;
  if row_.user_id is null then raise exception 'already_done'; end if;
  return row_;
end $$;

create function finish_exercise(p_position int, p_proof jsonb default '{}') returns exercise_progress
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int;
  t milestone_templates;
  row_ exercise_progress;
begin
  d := season_day(w);
  if d > 5 then raise exception 'rest_day'; end if;
  select * into t from milestone_templates where day_index = d and position = p_position;
  select * into row_ from exercise_progress
  where user_id = auth.uid() and week_id = w.id and day_index = d and position = p_position for update;
  if row_.user_id is null then raise exception 'not_started'; end if;
  if row_.completed_at is not null then return row_; end if;

  if t.kind = 'run' and w.effort_scale = 1 then
    if coalesce(p_proof ->> 'source', '') <> 'health_connect' then
      raise exception 'health_connect_required';
    end if;
    if t.target_meters is not null and coalesce((p_proof ->> 'meters')::numeric, 0) < t.target_meters then
      raise exception 'run_too_short';
    end if;
    if t.target_seconds is not null and coalesce((p_proof ->> 'seconds')::numeric, 0) < t.target_seconds then
      raise exception 'run_too_short';
    end if;
  elsif clock_timestamp() - row_.started_at < make_interval(secs => required_seconds(t, w.effort_scale)) then
    raise exception 'too_fast';
  end if;

  update exercise_progress set completed_at = clock_timestamp(), proof = p_proof
  where user_id = auth.uid() and week_id = w.id and day_index = d and position = p_position
  returning * into row_;
  return row_;
end $$;

---------------------------------------------------------------- finishing, scoring, prize

-- Service role only (the complete-milestone function). The lock on the week row
-- makes finish order strict: two people can never get the same rank.
create function record_completion(p_user_id uuid) returns daily_completions
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks;
  d int;
  next_rank int;
  c daily_completions;
begin
  w := current_season_week();
  select * into w from season_weeks where id = w.id for update;
  d := season_day(w);
  if d > 5 then raise exception 'rest_day'; end if;
  if w.settled_at is not null then raise exception 'week_settled'; end if;
  if (select count(*) from exercise_progress
      where user_id = p_user_id and week_id = w.id and day_index = d and completed_at is not null) < 5 then
    raise exception 'exercises_unfinished';
  end if;
  if exists (select 1 from daily_completions where week_id = w.id and day_index = d and user_id = p_user_id) then
    raise exception 'already_completed';
  end if;

  select count(*) + 1 into next_rank from daily_completions where week_id = w.id and day_index = d;
  insert into daily_completions (week_id, day_index, user_id, finish_rank, points)
  values (w.id, d, p_user_id, next_rank, greatest(0, 6 - next_rank))
  returning * into c;

  insert into player_week_scores (week_id, user_id) values (w.id, p_user_id)
  on conflict (week_id, user_id) do nothing;
  update player_week_scores
  set day_points[d + 1] = c.points, total = total + c.points
  where week_id = w.id and user_id = p_user_id;

  insert into season_pings (week_id) values (w.id)
  on conflict (week_id) do update set updated_at = clock_timestamp();
  return c;
end $$;

-- Anyone signed in may settle once the rest day has begun. Idempotent.
create function settle_season_week(p_week_id int) returns setof season_winners
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks;
  top int;
  n int;
  share numeric(18, 6);
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into w from season_weeks where id = p_week_id for update;
  if w.id is null then raise exception 'unknown_week'; end if;
  if w.settled_at is null then
    if season_day(w) < 6 then raise exception 'before_rest_day'; end if;
    select max(total) into top from player_week_scores where week_id = w.id;
    if coalesce(top, 0) > 0 then
      select count(*) into n from player_week_scores where week_id = w.id and total = top;
      share := trunc(w.prize_amount / n, 6);
      -- The indivisible remainder goes to the first of the tied winners.
      insert into season_winners (week_id, user_id, amount)
      select w.id, s.user_id,
             share + case when row_number() over (order by s.user_id) = 1
                          then w.prize_amount - share * n else 0 end
      from player_week_scores s where s.week_id = w.id and s.total = top;
    end if;
    update season_weeks set settled_at = clock_timestamp() where id = w.id;
    insert into season_pings (week_id) values (w.id)
    on conflict (week_id) do update set updated_at = clock_timestamp();
  end if;
  return query select * from season_winners where week_id = p_week_id;
end $$;

-- Mock claim: marks the prize as taken. No money moves.
create function claim_prize(p_week_id int) returns season_winners
language plpgsql security definer set search_path = public as $$
declare
  r season_winners;
begin
  update season_winners set claimed_at = clock_timestamp()
  where week_id = p_week_id and user_id = auth.uid() and claimed_at is null
  returning * into r;
  if r.user_id is null then raise exception 'nothing_to_claim'; end if;
  return r;
end $$;

---------------------------------------------------------------- boards (names only)

create function board_today(p_week_id int, p_day int)
returns table (user_id uuid, display_name text, points int, finish_rank int, tx_signature text)
language sql stable security definer set search_path = public as $$
  select c.user_id, p.display_name, c.points, c.finish_rank, c.tx_signature
  from daily_completions c join profiles p on p.id = c.user_id
  where c.week_id = p_week_id and c.day_index = p_day and auth.uid() is not null
  order by c.finish_rank;
$$;

create function board_week(p_week_id int)
returns table (user_id uuid, display_name text, points int, finish_rank int, tx_signature text)
language sql stable security definer set search_path = public as $$
  select s.user_id, p.display_name, s.total,
         rank() over (order by s.total desc)::int,
         (select c.tx_signature from daily_completions c
          where c.week_id = s.week_id and c.user_id = s.user_id
          order by c.completed_at desc limit 1)
  from player_week_scores s join profiles p on p.id = s.user_id
  where s.week_id = p_week_id and auth.uid() is not null
  order by s.total desc, p.display_name;
$$;

create function board_all_time()
returns table (user_id uuid, display_name text, points int, finish_rank int, wins int)
language sql stable security definer set search_path = public as $$
  with totals as (
    select s.user_id, sum(s.total)::int as points from player_week_scores s group by s.user_id
  )
  select t.user_id, p.display_name, t.points,
         rank() over (order by t.points desc)::int,
         (select count(*)::int from season_winners w where w.user_id = t.user_id)
  from totals t join profiles p on p.id = t.user_id
  where auth.uid() is not null
  order by t.points desc, p.display_name;
$$;

create function season_winner_names(p_week_id int)
returns table (user_id uuid, display_name text, amount numeric, claimed boolean)
language sql stable security definer set search_path = public as $$
  select w.user_id, p.display_name, w.amount, w.claimed_at is not null
  from season_winners w join profiles p on p.id = w.user_id
  where w.week_id = p_week_id and auth.uid() is not null;
$$;

---------------------------------------------------------------- grants

revoke execute on function
  season_day(season_weeks, timestamptz), current_season_week(), start_demo_week(int, numeric),
  required_seconds(milestone_templates, numeric), start_exercise(int), finish_exercise(int, jsonb),
  record_completion(uuid), settle_season_week(int), claim_prize(int), board_today(int, int),
  board_week(int), board_all_time(), season_winner_names(int)
  from public, anon, authenticated;
grant execute on function
  season_day(season_weeks, timestamptz), current_season_week(), start_demo_week(int, numeric),
  required_seconds(milestone_templates, numeric), start_exercise(int), finish_exercise(int, jsonb),
  settle_season_week(int), claim_prize(int), board_today(int, int), board_week(int),
  board_all_time(), season_winner_names(int)
  to authenticated, service_role;
grant execute on function record_completion(uuid) to service_role;

grant select, insert, update, delete on
  milestone_templates, season_weeks, exercise_progress, daily_completions, player_week_scores,
  season_winners, app_settings, season_pings
  to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table season_pings;
  end if;
end $$;
