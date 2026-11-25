-- SquadFit off-chain schema.

create type goal_type as enum ('steps', 'workouts');
create type activity_source as enum ('health_connect', 'manual');
create type pledge_status as enum ('locked', 'returned', 'forfeited');
create type vouch_status as enum ('locked', 'returned', 'slashed');

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 40),
  age int check (age between 13 and 100),
  height_cm numeric check (height_cm between 80 and 250),
  weight_kg numeric check (weight_kg between 25 and 300),
  goal_text text,
  wallet_address text,
  created_at timestamptz not null default now()
);

create table squads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  admin_id uuid not null references profiles (id),
  goal_type goal_type not null,
  goal_target int not null check (goal_target > 0),
  pledge_amount numeric(18, 6) not null check (pledge_amount > 0 and pledge_amount <= 100),
  week_length_seconds int not null default 604800 check (week_length_seconds >= 60),
  current_week int not null default 1,
  week_started_at timestamptz not null default now(),
  -- IANA zone used to map the week onto activity dates.
  timezone text not null default 'UTC',
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_at timestamptz not null default now()
);

create table squad_members (
  squad_id uuid not null references squads (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);

create table daily_activity (
  user_id uuid not null references profiles (id) on delete cascade,
  date date not null,
  -- The cap is also enforced here so a direct table write cannot bypass sync-activity.
  steps int not null default 0 check (steps between 0 and 40000),
  workouts int not null default 0 check (workouts between 0 and 10),
  source activity_source not null,
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

create table activity_flags (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  date date not null,
  steps int not null,
  created_at timestamptz not null default now()
);

create table pledges (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references squads (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  week int not null,
  amount numeric(18, 6) not null check (amount > 0),
  status pledge_status not null default 'locked',
  payout numeric(18, 6),
  unique (squad_id, user_id, week)
);

create table vouches (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references squads (id) on delete cascade,
  voucher_id uuid not null references profiles (id) on delete cascade,
  member_id uuid not null references profiles (id) on delete cascade,
  week int not null,
  amount numeric(18, 6) not null check (amount > 0 and amount <= 100),
  status vouch_status not null default 'locked',
  payout numeric(18, 6),
  check (voucher_id <> member_id),
  unique (squad_id, voucher_id, member_id, week)
);

create table settlements (
  squad_id uuid not null references squads (id) on delete cascade,
  week int not null,
  result jsonb not null,
  settled_at timestamptz not null default now(),
  primary key (squad_id, week)
);

create table streaks (
  user_id uuid primary key references profiles (id) on delete cascade,
  current_streak int not null default 0,
  best_streak int not null default 0,
  weeks_completed int not null default 0
);

create table workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  source_url text not null,
  title text not null,
  plan_json jsonb not null,
  created_at timestamptz not null default now()
);

create table coach_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  summary text
);

-- Content-free change signal: members may not read each other's daily rows,
-- so the leaderboard subscribes to this and then calls weekly_progress().
create table squad_pings (
  squad_id uuid primary key references squads (id) on delete cascade,
  updated_at timestamptz not null default now()
);

---------------------------------------------------------------- triggers

create function enforce_squad_size() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Lock the squad row so two simultaneous joins cannot both see 7 members.
  perform 1 from squads where id = new.squad_id for update;
  if (select count(*) from squad_members where squad_id = new.squad_id) >= 8 then
    raise exception 'squad_full';
  end if;
  return new;
end $$;

create trigger squad_members_max_8 before insert on squad_members
  for each row execute function enforce_squad_size();

create function ping_squads(p_squad_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  insert into squad_pings (squad_id, updated_at)
  select distinct id, clock_timestamp() from unnest(p_squad_ids) as id
  on conflict (squad_id) do update set updated_at = excluded.updated_at;
$$;

create function ping_on_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform ping_squads(array(select squad_id from squad_members where user_id = new.user_id));
  return new;
end $$;

create trigger daily_activity_ping after insert or update on daily_activity
  for each row execute function ping_on_activity();

create function ping_on_squad_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform ping_squads(array[new.squad_id]);
  return new;
end $$;

create trigger squad_members_ping after insert on squad_members
  for each row execute function ping_on_squad_row();
create trigger pledges_ping after insert or update on pledges
  for each row execute function ping_on_squad_row();
create trigger vouches_ping after insert or update on vouches
  for each row execute function ping_on_squad_row();
