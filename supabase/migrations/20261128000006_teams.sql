-- Team challenge with a repeating weekly cycle. Replaces squad pledges and the
-- individual race; those older tables are left in place, unused.
--
-- A "week" is six milestone days and a rest day. Weeks roll over by themselves.
-- Four weeks make a season. The money rules live in the teams program; these
-- tables mirror it and hold the exercise schedule.

------------------------------------------------------- the schedule, four weeks

alter table milestone_templates add column plan int not null default 1 check (plan between 1 and 4);
alter table milestone_templates drop constraint milestone_templates_pkey;
alter table milestone_templates add primary key (plan, day_index, position);

-- Weeks 2, 3 and 4 start as week 1 made 10, 20 and 30 percent harder.
insert into milestone_templates
  (plan, day_index, position, theme, name, kind, target_reps, target_seconds, target_meters)
select p, t.day_index, t.position, t.theme,
  case
    when t.kind = 'reps' then r.reps || ' ' || regexp_replace(t.name, '^[0-9]+ ', '')
    when t.kind = 'hold' then r.seconds || ' s plank'
    when t.target_meters is not null then 'Run ' || round(r.meters / 1000.0, 2)::float8 || ' km'
    else 'Jog ' || r.seconds / 60 || ' min'
  end,
  t.kind, r.reps, r.seconds, r.meters
from milestone_templates t
cross join generate_series(2, 4) as p
cross join lateral (
  select
    (t.target_reps * (90 + 10 * p) + 99) / 100 as reps,
    case
      -- Jogs stay in whole minutes.
      when t.kind = 'run' then (t.target_seconds * (90 + 10 * p) + 5999) / 6000 * 60
      else (t.target_seconds * (90 + 10 * p) + 99) / 100
    end as seconds,
    (t.target_meters * (90 + 10 * p) + 99) / 100 as meters
) r
where t.plan = 1;

-- Each week also changes the mix, not only the numbers.
update milestone_templates t
set name = regexp_replace(t.name, '^([0-9]+) .*$', '\1 ' || s.label)
from (values
  (2, 0, 3, 'star jumps'), (2, 1, 4, 'reverse lunges'), (2, 2, 4, 'butt kicks'),
  (2, 3, 2, 'skater hops'), (2, 4, 4, 'leg raises'), (2, 5, 4, 'squat thrusts'),
  (3, 0, 3, 'high knees'), (3, 1, 3, 'mountain climbers'), (3, 2, 3, 'star jumps'),
  (3, 3, 3, 'tuck jumps'), (3, 4, 2, 'pike push-ups'), (3, 5, 2, 'jumping lunges'),
  (4, 0, 4, 'jump squats'), (4, 2, 1, 'double unders or skips'), (4, 3, 3, 'squat thrusts'),
  (4, 5, 4, 'plank jacks')
) as s(plan, day_index, position, label)
where t.plan = s.plan and t.day_index = s.day_index and t.position = s.position;

-- Week 4 is the challenge week: an extra jog on both calisthenics days.
update milestone_templates
set name = 'Jog 8 min', kind = 'run', target_reps = null, target_seconds = 480, target_meters = null
where plan = 4 and day_index in (1, 4) and position = 3;

------------------------------------------------------------------------- weeks

alter table season_weeks add column kind text not null default 'race';
alter table season_weeks add column week_no int not null default 1;
-- The week's number inside the program. Consecutive within a run.
alter table season_weeks add column chain_number int unique;
alter table season_weeks add column global_tx text;

-- First chain number of the four-week season this week belongs to.
create function season_of(w season_weeks) returns int
language sql immutable as $$ select w.chain_number - (w.week_no - 1) % 4 $$;

------------------------------------------------------------------------- teams

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 24),
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  admin_id uuid not null references profiles (id),
  chain_address text,
  created_at timestamptz not null default now()
);
create unique index teams_name_unique on teams (lower(trim(name)));

create table team_members (
  team_id uuid not null references teams (id) on delete cascade,
  user_id uuid not null unique references profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table team_deposits (
  season_id int not null references season_weeks (id) on delete cascade,
  team_id uuid not null references teams (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  tx_signature text,
  primary key (season_id, user_id)
);

create table daily_finishes (
  season_id int not null references season_weeks (id) on delete cascade,
  team_id uuid not null references teams (id) on delete cascade,
  day_index int not null check (day_index between 0 and 5),
  user_id uuid not null references profiles (id) on delete cascade,
  finish_rank int not null,
  -- Everything the program awarded for this finish, bonus included.
  points int not null,
  bonus int not null default 0,
  tx_signature text,
  completed_at timestamptz not null default clock_timestamp(),
  primary key (season_id, user_id, day_index),
  unique (season_id, team_id, day_index, finish_rank)
);

-- Filled when the program settles a team's week.
create table team_results (
  season_id int not null references season_weeks (id) on delete cascade,
  team_id uuid not null references teams (id) on delete cascade,
  total int not null,
  depositors int not null,
  -- [{"userId": "...", "amount": 30}]
  claimable jsonb not null,
  is_top boolean not null default false,
  tx_signature text,
  primary key (season_id, team_id)
);

-- Filled when the program settles a four-week season.
create table season_champions (
  first_chain int not null,
  team_id uuid not null references teams (id) on delete cascade,
  -- The week whose depositors may claim.
  season_id int not null references season_weeks (id) on delete cascade,
  tx_signature text,
  primary key (first_chain, team_id)
);

create table prize_claims (
  season_id int not null references season_weeks (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('team', 'grand', 'season')),
  amount numeric(18, 6) not null,
  tx_signature text not null,
  primary key (season_id, user_id, kind)
);

create table season_badges (
  first_chain int not null,
  user_id uuid not null references profiles (id) on delete cascade,
  mint text not null,
  tx_signature text not null,
  primary key (first_chain, user_id)
);

create function enforce_team_size() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from teams where id = new.team_id for update;
  if (select count(*) from team_members where team_id = new.team_id) >= 8 then
    raise exception 'team_full';
  end if;
  return new;
end $$;
create trigger team_members_max_8 before insert on team_members
  for each row execute function enforce_team_size();

create function ping_season() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into season_pings (week_id) values (new.season_id)
  on conflict (week_id) do update set updated_at = clock_timestamp();
  return new;
end $$;
create trigger finishes_ping after insert on daily_finishes for each row execute function ping_season();
create trigger deposits_ping after insert on team_deposits for each row execute function ping_season();
create trigger results_ping after insert or update on team_results for each row execute function ping_season();

-- Readable by signed-in users; only the server writes.
alter table teams enable row level security;
alter table team_members enable row level security;
alter table team_deposits enable row level security;
alter table daily_finishes enable row level security;
alter table team_results enable row level security;
alter table season_champions enable row level security;
alter table prize_claims enable row level security;
alter table season_badges enable row level security;
create policy everyone_reads on teams for select to authenticated using (true);
create policy everyone_reads on team_members for select to authenticated using (true);
create policy everyone_reads on team_deposits for select to authenticated using (true);
create policy everyone_reads on daily_finishes for select to authenticated using (true);
create policy everyone_reads on team_results for select to authenticated using (true);
create policy everyone_reads on season_champions for select to authenticated using (true);
create policy own_claims on prize_claims for select to authenticated using (user_id = auth.uid());
create policy own_badges on season_badges for select to authenticated using (user_id = auth.uid());

-------------------------------------------------------------------- the cycle

-- The week being raced or rested. Opens the next one once the rest day begins,
-- so deposits for it can start. A short run is used while it is still going.
create or replace function current_season_week() returns season_weeks
language plpgsql security definer set search_path = public as $$
declare
  latest season_weeks;
  w season_weeks;
  short boolean;
  length interval;
  start_at timestamptz;
  sunday timestamp;
begin
  perform pg_advisory_xact_lock(hashtext('season_week'));
  select * into latest from season_weeks where kind = 'team' and effort_scale < 1
  order by chain_number desc limit 1;
  short := latest.id is not null
    and clock_timestamp() < latest.starts_at + make_interval(secs => 7 * latest.day_seconds) + interval '1 hour';
  if not short then
    select * into latest from season_weeks where kind = 'team' and effort_scale = 1
    order by chain_number desc limit 1;
  end if;

  if latest.id is null then
    -- The next Sunday 00:00 IST, so there is time to deposit.
    sunday := date_trunc('day', clock_timestamp() at time zone 'Asia/Kolkata');
    sunday := sunday + make_interval(days => 7 - extract(dow from sunday)::int);
    insert into season_weeks (starts_at, kind, week_no, chain_number)
    values (sunday at time zone 'Asia/Kolkata', 'team', 1,
            (select coalesce(max(chain_number), 0) / 1000 * 1000 + 1001 from season_weeks))
    returning * into latest;
  elsif clock_timestamp() >= latest.starts_at + make_interval(secs => 6 * latest.day_seconds) then
    -- Same rule as start_week in the program.
    length := make_interval(secs => 7 * latest.day_seconds);
    start_at := latest.starts_at + length;
    if start_at <= clock_timestamp() then
      start_at := start_at + length * (floor(
        extract(epoch from clock_timestamp() - start_at) / extract(epoch from length)) + 1);
    end if;
    insert into season_weeks (starts_at, day_seconds, effort_scale, kind, week_no, chain_number)
    values (start_at, latest.day_seconds, latest.effort_scale, 'team',
            latest.week_no + 1, latest.chain_number + 1)
    returning * into latest;
  end if;

  select * into w from season_weeks
  where kind = 'team' and chain_number / 1000 = latest.chain_number / 1000
    and starts_at <= clock_timestamp()
  order by chain_number desc limit 1;
  if w.id is null then return latest; end if;
  return w;
end $$;

-- The week still taking deposits, if any.
create function next_season_week() returns season_weeks
language plpgsql security definer set search_path = public as $$
declare
  c season_weeks := current_season_week();
  w season_weeks;
begin
  select * into w from season_weeks
  where kind = 'team' and chain_number / 1000 = c.chain_number / 1000
    and starts_at > clock_timestamp()
  order by chain_number limit 1;
  return w;
end $$;

-- A new run with 3-minute days, starting in 3 minutes.
create function start_short_week() returns season_weeks
language plpgsql security definer set search_path = public as $$
declare w season_weeks;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not (select demo_mode from app_settings) then raise exception 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('season_week'));
  insert into season_weeks (starts_at, day_seconds, effort_scale, kind, week_no, chain_number)
  values (clock_timestamp() + interval '3 minutes', 180, 0.02, 'team', 1,
          (select coalesce(max(chain_number), 0) / 1000 * 1000 + 1001 from season_weeks))
  returning * into w;
  return w;
end $$;

------------------------------------------------------------------ team changes

-- True while this team is racing, when nobody may join or leave.
create function team_locked(p_team_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_deposits d join season_weeks w on w.id = d.season_id
    where d.team_id = p_team_id
      and clock_timestamp() >= w.starts_at
      and clock_timestamp() < w.starts_at + make_interval(secs => 6 * w.day_seconds)
  );
$$;

create function create_team(p_name text) returns teams
language plpgsql security definer set search_path = public as $$
declare t teams;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from team_members where user_id = auth.uid()) then raise exception 'already_in_team'; end if;
  begin
    insert into teams (name, admin_id) values (trim(p_name), auth.uid()) returning * into t;
  exception when unique_violation then
    raise exception 'name_taken';
  end;
  insert into team_members (team_id, user_id) values (t.id, auth.uid());
  return t;
end $$;

-- By invite code or exact team name.
create function join_team(p_code_or_name text) returns teams
language plpgsql security definer set search_path = public as $$
declare t teams;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into t from teams
  where invite_code = lower(trim(p_code_or_name)) or lower(trim(name)) = lower(trim(p_code_or_name));
  if t.id is null then raise exception 'invalid_invite'; end if;
  if exists (select 1 from team_members where user_id = auth.uid()) then
    if exists (select 1 from team_members where user_id = auth.uid() and team_id = t.id) then return t; end if;
    raise exception 'already_in_team';
  end if;
  if team_locked(t.id) then raise exception 'mid_week'; end if;
  insert into team_members (team_id, user_id) values (t.id, auth.uid());
  return t;
end $$;

create function leave_team() returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select team_id into t from team_members where user_id = auth.uid();
  if t is null then return; end if;
  if team_locked(t) then raise exception 'mid_week'; end if;
  delete from team_members where user_id = auth.uid();
end $$;

create function team_roster(p_team_id uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.display_name from team_members m join profiles p on p.id = m.user_id
  where m.team_id = p_team_id and auth.uid() is not null
  order by m.joined_at, p.display_name;
$$;

-- Names for results, including people who have since left the team.
create function player_names(p_ids uuid[])
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select id, display_name from profiles where id = any (p_ids) and auth.uid() is not null;
$$;

create function all_time_teams()
returns table (team_id uuid, name text, points bigint, wins bigint, titles bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name,
    coalesce((select sum(f.points) from daily_finishes f where f.team_id = t.id), 0),
    (select count(*) from team_results r where r.team_id = t.id and r.is_top),
    (select count(*) from season_champions c where c.team_id = t.id)
  from teams t
  where auth.uid() is not null
  order by 5 desc, 4 desc, 3 desc, 2;
$$;

------------------------------------------------------------------- exercising

-- Raises unless the player may send today's finish to the program.
create or replace function ready_to_complete(p_user_id uuid)
returns table (week_id int, day int)
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int := season_day(w);
  t uuid;
begin
  if d < 0 then raise exception 'week_not_started'; end if;
  if d > 5 then raise exception 'rest_day'; end if;
  select team_id into t from team_deposits x where x.season_id = w.id and x.user_id = p_user_id;
  if t is null then raise exception 'no_deposit'; end if;
  if (select count(*) from team_deposits x where x.season_id = w.id and x.team_id = t) < 5 then
    raise exception 'team_too_small';
  end if;
  if (select count(*) from exercise_progress e
      where e.user_id = p_user_id and e.week_id = w.id and e.day_index = d and e.completed_at is not null) < 5 then
    raise exception 'exercises_unfinished';
  end if;
  if exists (select 1 from daily_finishes f
             where f.season_id = w.id and f.day_index = d and f.user_id = p_user_id) then
    raise exception 'already_completed';
  end if;
  return query select w.id, d;
end $$;

create or replace function start_exercise(p_position int) returns exercise_progress
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int;
  row_ exercise_progress;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  d := season_day(w);
  if d < 0 then raise exception 'week_not_started'; end if;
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

create or replace function finish_exercise(p_position int, p_proof jsonb default '{}') returns exercise_progress
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int;
  t milestone_templates;
  row_ exercise_progress;
begin
  d := season_day(w);
  if d < 0 then raise exception 'week_not_started'; end if;
  if d > 5 then raise exception 'rest_day'; end if;
  select * into t from milestone_templates
  where plan = (w.week_no - 1) % 4 + 1 and day_index = d and position = p_position;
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

------------------------------------------------------------------------ access

revoke execute on function
  season_of(season_weeks), next_season_week(), start_short_week(), team_locked(uuid), create_team(text),
  join_team(text), leave_team(), team_roster(uuid), player_names(uuid[]), all_time_teams(),
  enforce_team_size(), ping_season()
  from public, anon, authenticated;
grant execute on function
  next_season_week(), start_short_week(), team_locked(uuid), create_team(text), join_team(text),
  leave_team(), team_roster(uuid), player_names(uuid[]), all_time_teams()
  to authenticated, service_role;
grant execute on function season_of(season_weeks) to service_role;

grant select, insert, update, delete on
  teams, team_members, team_deposits, daily_finishes, team_results, season_champions,
  prize_claims, season_badges
  to authenticated, service_role;
