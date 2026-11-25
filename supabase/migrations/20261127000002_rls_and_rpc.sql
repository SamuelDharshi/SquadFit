-- Row Level Security and the server-side operations used by MockChainService.

create function is_squad_member(p_squad uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from squad_members where squad_id = p_squad and user_id = auth.uid());
$$;

create function shares_squad_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from squad_members mine
    join squad_members theirs using (squad_id)
    where mine.user_id = auth.uid() and theirs.user_id = p_user
  );
$$;

alter table profiles enable row level security;
alter table squads enable row level security;
alter table squad_members enable row level security;
alter table daily_activity enable row level security;
alter table activity_flags enable row level security;
alter table pledges enable row level security;
alter table vouches enable row level security;
alter table settlements enable row level security;
alter table streaks enable row level security;
alter table workout_plans enable row level security;
alter table coach_sessions enable row level security;
alter table squad_pings enable row level security;

-- Own rows. Profiles hold body measurements, so squad-mates get names via RPC only.
create policy own_profile on profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy own_activity on daily_activity for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_plans on workout_plans for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_sessions on coach_sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Squad data: members read; all writes go through the functions below.
create policy member_read on squads for select to authenticated using (is_squad_member(id));
create policy member_read on squad_members for select to authenticated using (is_squad_member(squad_id));
create policy member_read on pledges for select to authenticated using (is_squad_member(squad_id));
create policy member_read on vouches for select to authenticated using (is_squad_member(squad_id));
create policy member_read on settlements for select to authenticated using (is_squad_member(squad_id));
create policy member_read on squad_pings for select to authenticated using (is_squad_member(squad_id));
create policy squadmate_read on streaks for select to authenticated
  using (user_id = auth.uid() or shares_squad_with(user_id));

---------------------------------------------------------------- squad operations

create function week_deadline(s squads) returns timestamptz
language sql stable as $$
  select s.week_started_at + make_interval(secs => s.week_length_seconds);
$$;

create function create_squad(
  p_name text,
  p_goal_type goal_type,
  p_goal_target int,
  p_pledge_amount numeric,
  p_week_length_seconds int default 604800,
  p_timezone text default 'UTC'
) returns squads
language plpgsql security definer set search_path = public as $$
declare
  s squads;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    p_timezone := 'UTC';
  end if;
  insert into squads (name, admin_id, goal_type, goal_target, pledge_amount, week_length_seconds, timezone)
  values (trim(p_name), auth.uid(), p_goal_type, p_goal_target, p_pledge_amount, p_week_length_seconds, p_timezone)
  returning * into s;
  insert into squad_members (squad_id, user_id) values (s.id, auth.uid());
  return s;
end $$;

create function join_squad(p_invite_code text) returns squads
language plpgsql security definer set search_path = public as $$
declare
  s squads;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into s from squads where invite_code = lower(trim(p_invite_code));
  if s.id is null then raise exception 'invalid_invite'; end if;
  if not exists (select 1 from squad_members where squad_id = s.id and user_id = auth.uid()) then
    insert into squad_members (squad_id, user_id) values (s.id, auth.uid());
  end if;
  return s;
end $$;

create function place_pledge(p_squad_id uuid) returns pledges
language plpgsql security definer set search_path = public as $$
declare
  s squads;
  p pledges;
begin
  if not is_squad_member(p_squad_id) then raise exception 'not_a_member'; end if;
  select * into s from squads where id = p_squad_id for update;
  if now() >= week_deadline(s) then raise exception 'after_deadline'; end if;
  insert into pledges (squad_id, user_id, week, amount)
  values (s.id, auth.uid(), s.current_week, s.pledge_amount)
  on conflict (squad_id, user_id, week) do nothing
  returning * into p;
  if p.id is null then raise exception 'already_pledged'; end if;
  return p;
end $$;

-- Same rules as checkVouch() in settlement.ts.
create function place_vouch(p_squad_id uuid, p_member_id uuid, p_amount numeric) returns vouches
language plpgsql security definer set search_path = public as $$
declare
  s squads;
  v vouches;
begin
  if not is_squad_member(p_squad_id) then raise exception 'not_a_member'; end if;
  if p_member_id = auth.uid() then raise exception 'self_vouch'; end if;
  -- The row lock serialises vouches, so A->B and B->A cannot both slip through.
  select * into s from squads where id = p_squad_id for update;
  if now() >= week_deadline(s) then raise exception 'after_deadline'; end if;
  if not exists (select 1 from pledges where squad_id = s.id and user_id = p_member_id and week = s.current_week) then
    raise exception 'member_has_not_pledged';
  end if;
  if exists (select 1 from vouches where squad_id = s.id and week = s.current_week
             and voucher_id = p_member_id and member_id = auth.uid()) then
    raise exception 'reciprocal';
  end if;
  insert into vouches (squad_id, voucher_id, member_id, week, amount)
  values (s.id, auth.uid(), p_member_id, s.current_week, round(p_amount, 6))
  on conflict (squad_id, voucher_id, member_id, week) do nothing
  returning * into v;
  if v.id is null then raise exception 'duplicate'; end if;
  return v;
end $$;

-- Totals for the squad's current week. Callable by members and by the service role.
create function weekly_progress(p_squad_id uuid)
returns table (user_id uuid, display_name text, steps bigint, workouts bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  s squads;
  first_day date;
  day_count int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not is_squad_member(p_squad_id) then
    raise exception 'not_a_member';
  end if;
  select * into s from squads where id = p_squad_id;
  first_day := (s.week_started_at at time zone s.timezone)::date;
  day_count := greatest(1, ceil(s.week_length_seconds / 86400.0)::int);
  return query
    select m.user_id,
           pr.display_name,
           coalesce(sum(a.steps), 0)::bigint,
           coalesce(sum(a.workouts), 0)::bigint,
           coalesce(sum(case when s.goal_type = 'steps' then a.steps else a.workouts end), 0)::bigint
    from squad_members m
    join profiles pr on pr.id = m.user_id
    left join daily_activity a
      on a.user_id = m.user_id and a.date >= first_day and a.date < first_day + day_count
    where m.squad_id = p_squad_id
    group by m.user_id, pr.display_name
    order by 5 desc, 2;
end $$;

-- Writes a computed settlement atomically. Returns the stored result, so a
-- second call for the same (squad, week) is a no-op that returns the first.
create function apply_settlement(p_squad_id uuid, p_week int, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s squads;
  stored jsonb;
  item jsonb;
begin
  select * into s from squads where id = p_squad_id for update;
  if s.id is null then raise exception 'unknown_squad'; end if;
  select result into stored from settlements where squad_id = p_squad_id and week = p_week;
  if stored is not null then return stored; end if;
  if p_week <> s.current_week then raise exception 'wrong_week'; end if;
  if now() < week_deadline(s) then raise exception 'before_deadline'; end if;
  -- Refuse a result computed from a stale set of stakes.
  if (select count(*) from pledges where squad_id = p_squad_id and week = p_week)
       <> jsonb_array_length(p_result -> 'pledges')
     or (select count(*) from vouches where squad_id = p_squad_id and week = p_week)
       <> jsonb_array_length(p_result -> 'vouches') then
    raise exception 'stale_settlement';
  end if;

  for item in select * from jsonb_array_elements(p_result -> 'pledges') loop
    update pledges set status = (item ->> 'status')::pledge_status, payout = (item ->> 'payout')::numeric
    where id = (item ->> 'id')::uuid and squad_id = p_squad_id and week = p_week;

    insert into streaks as st (user_id, current_streak, best_streak, weeks_completed)
    select (item ->> 'userId')::uuid, h, h, h
    from (select case when (item ->> 'hit')::boolean then 1 else 0 end as h) x
    on conflict (user_id) do update set
      current_streak = case when excluded.current_streak = 1 then st.current_streak + 1 else 0 end,
      best_streak = greatest(st.best_streak,
        case when excluded.current_streak = 1 then st.current_streak + 1 else 0 end),
      weeks_completed = st.weeks_completed + excluded.weeks_completed;
  end loop;

  for item in select * from jsonb_array_elements(p_result -> 'vouches') loop
    update vouches set status = (item ->> 'status')::vouch_status, payout = (item ->> 'payout')::numeric
    where id = (item ->> 'id')::uuid and squad_id = p_squad_id and week = p_week;
  end loop;

  insert into settlements (squad_id, week, result) values (p_squad_id, p_week, p_result);
  update squads set current_week = current_week + 1, week_started_at = now() where id = p_squad_id;
  return p_result;
end $$;

---------------------------------------------------------------- grants

revoke execute on all functions in schema public from public, anon;
grant execute on function
  is_squad_member(uuid), shares_squad_with(uuid), week_deadline(squads),
  create_squad(text, goal_type, int, numeric, int, text), join_squad(text),
  place_pledge(uuid), place_vouch(uuid, uuid, numeric), weekly_progress(uuid)
  to authenticated, service_role;
revoke execute on function apply_settlement(uuid, int, jsonb), ping_squads(uuid[]) from authenticated;
grant execute on function apply_settlement(uuid, int, jsonb) to service_role;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table squad_pings;
  end if;
end $$;
