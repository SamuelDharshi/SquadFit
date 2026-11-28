-- The daily race is now decided on Solana. The database only checks the exercises
-- and mirrors what the program recorded.

-- Placeholder addresses from before the program existed.
update profiles set wallet_address = null where wallet_address like 'MOCK%';
create unique index profiles_wallet_unique on profiles (wallet_address);

-- A wallet is only attached by the server, after it has checked a signature.
create function protect_wallet_address() returns trigger
language plpgsql as $$
begin
  if coalesce(auth.role(), '') = 'authenticated'
     and new.wallet_address is distinct from (case when tg_op = 'UPDATE' then old.wallet_address end) then
    raise exception 'wallet_is_server_managed';
  end if;
  return new;
end $$;

create trigger profiles_protect_wallet before insert or update on profiles
  for each row execute function protect_wallet_address();

alter table season_weeks add column chain_address text;
alter table season_winners add column wallet text;

-- Decided by the program now.
drop function record_completion(uuid);
drop function settle_season_week(int);
drop function claim_prize(int);

-- Raises unless the player may send today's completion to the program.
create function ready_to_complete(p_user_id uuid)
returns table (week_id int, day int)
language plpgsql security definer set search_path = public as $$
declare
  w season_weeks := current_season_week();
  d int := season_day(w);
begin
  if d > 5 then raise exception 'rest_day'; end if;
  if w.settled_at is not null then raise exception 'week_settled'; end if;
  if (select count(*) from exercise_progress e
      where e.user_id = p_user_id and e.week_id = w.id and e.day_index = d and e.completed_at is not null) < 5 then
    raise exception 'exercises_unfinished';
  end if;
  if exists (select 1 from daily_completions c
             where c.week_id = w.id and c.day_index = d and c.user_id = p_user_id) then
    raise exception 'already_completed';
  end if;
  return query select w.id, d;
end $$;

create function record_chain_completion(
  p_user_id uuid, p_week_id int, p_day int, p_rank int, p_points int, p_tx text
) returns daily_completions
language plpgsql security definer set search_path = public as $$
declare
  c daily_completions;
begin
  insert into daily_completions (week_id, day_index, user_id, finish_rank, points, tx_signature)
  values (p_week_id, p_day, p_user_id, p_rank, p_points, p_tx)
  on conflict (week_id, day_index, user_id) do nothing
  returning * into c;
  if c.user_id is null then raise exception 'already_completed'; end if;

  insert into player_week_scores (week_id, user_id) values (p_week_id, p_user_id)
  on conflict (week_id, user_id) do nothing;
  update player_week_scores
  set day_points[p_day + 1] = p_points, total = total + p_points
  where week_id = p_week_id and user_id = p_user_id;

  insert into season_pings (week_id) values (p_week_id)
  on conflict (week_id) do update set updated_at = clock_timestamp();
  return c;
end $$;

-- p_winners: [{"wallet": "...", "amount": 20}], as read from the program.
create function record_chain_settlement(p_week_id int, p_winners jsonb, p_tx text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update season_weeks set settled_at = coalesce(settled_at, clock_timestamp()), settle_tx = p_tx
  where id = p_week_id;
  insert into season_winners (week_id, user_id, amount, wallet)
  select p_week_id, p.id, (x ->> 'amount')::numeric, p.wallet_address
  from jsonb_array_elements(p_winners) x
  join profiles p on p.wallet_address = x ->> 'wallet'
  on conflict (week_id, user_id) do nothing;
  insert into season_pings (week_id) values (p_week_id)
  on conflict (week_id) do update set updated_at = clock_timestamp();
end $$;

drop function season_winner_names(int);
create function season_winner_names(p_week_id int)
returns table (user_id uuid, display_name text, amount numeric, claimed boolean, claim_tx text)
language sql stable security definer set search_path = public as $$
  select w.user_id, p.display_name, w.amount, w.claimed_at is not null, w.claim_tx
  from season_winners w join profiles p on p.id = w.user_id
  where w.week_id = p_week_id and auth.uid() is not null;
$$;

revoke execute on function
  protect_wallet_address(), ready_to_complete(uuid),
  record_chain_completion(uuid, int, int, int, int, text), record_chain_settlement(int, jsonb, text),
  season_winner_names(int)
  from public, anon, authenticated;
grant execute on function
  ready_to_complete(uuid), record_chain_completion(uuid, int, int, int, int, text),
  record_chain_settlement(int, jsonb, text), season_winner_names(int)
  to service_role;
grant execute on function season_winner_names(int) to authenticated;
