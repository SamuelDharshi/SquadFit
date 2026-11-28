-- Squad pledges, vouches, settlement and streaks now live in the Solana squads
-- program. The database keeps a copy, written only by the server.

alter table squads add column chain_address text;
alter table pledges add column tx_signature text;
alter table vouches add column tx_signature text;
alter table settlements add column tx_signature text;

create table squad_claims (
  squad_id uuid not null references squads (id) on delete cascade,
  week int not null,
  user_id uuid not null references profiles (id) on delete cascade,
  amount numeric(18, 6) not null,
  tx_signature text not null,
  primary key (squad_id, week, user_id)
);
alter table squad_claims enable row level security;
create policy member_read on squad_claims for select to authenticated using (is_squad_member(squad_id));
grant select, insert, update, delete on squad_claims to authenticated, service_role;

-- Stakes recorded before the program existed never moved any money.
delete from pledges;
delete from vouches;
delete from settlements;
delete from streaks;

drop function place_pledge(uuid);
drop function place_vouch(uuid, uuid, numeric);
drop function apply_settlement(uuid, int, jsonb);

-- The program accepts pledges of 1 to 10 USDC.
alter table squads add constraint squads_pledge_range check (pledge_amount between 1 and 10) not valid;

-- Stores a settlement the program has already made, once, and copies the streaks.
-- p_streaks: [{"userId": "...", "current": 1, "best": 1, "completed": 1}]
create function record_squad_settlement(
  p_squad_id uuid, p_week int, p_result jsonb, p_tx text,
  p_next_week int, p_next_start timestamptz, p_streaks jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
begin
  insert into settlements (squad_id, week, result, tx_signature)
  values (p_squad_id, p_week, p_result, p_tx)
  on conflict (squad_id, week) do nothing;

  for item in select * from jsonb_array_elements(p_result -> 'pledges') loop
    update pledges set status = (item ->> 'status')::pledge_status, payout = (item ->> 'payout')::numeric
    where squad_id = p_squad_id and week = p_week and user_id = (item ->> 'userId')::uuid;
  end loop;
  for item in select * from jsonb_array_elements(p_result -> 'vouches') loop
    update vouches set status = (item ->> 'status')::vouch_status, payout = (item ->> 'payout')::numeric
    where squad_id = p_squad_id and week = p_week
      and voucher_id = (item ->> 'voucherId')::uuid and member_id = (item ->> 'memberId')::uuid;
  end loop;
  for item in select * from jsonb_array_elements(p_streaks) loop
    insert into streaks (user_id, current_streak, best_streak, weeks_completed)
    values ((item ->> 'userId')::uuid, (item ->> 'current')::int, (item ->> 'best')::int,
            (item ->> 'completed')::int)
    on conflict (user_id) do update set current_streak = excluded.current_streak,
      best_streak = excluded.best_streak, weeks_completed = excluded.weeks_completed;
  end loop;

  update squads set current_week = p_next_week, week_started_at = p_next_start
  where id = p_squad_id and current_week < p_next_week;
  perform ping_squads(array[p_squad_id]);
end $$;

revoke execute on function record_squad_settlement(uuid, int, jsonb, text, int, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function record_squad_settlement(uuid, int, jsonb, text, int, timestamptz, jsonb)
  to service_role;
