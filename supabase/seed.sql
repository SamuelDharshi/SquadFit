-- Test data: two teams of five, all with the password "squadfit-demo".
-- Safe to run more than once. Wallets are linked by scripts/setup-teams.mjs.

-- Hosted Supabase keeps pgcrypto (crypt, gen_salt) in the `extensions` schema.
set search_path = public, extensions;

create temporary table seed_players (id uuid, name text, team text);
insert into seed_players values
  ('a1000000-0000-4000-8000-000000000001', 'Aanya', 'Night Owls'),
  ('a1000000-0000-4000-8000-000000000002', 'Dev', 'Night Owls'),
  ('a1000000-0000-4000-8000-000000000003', 'Isha', 'Night Owls'),
  ('a1000000-0000-4000-8000-000000000004', 'Kabir', 'Night Owls'),
  ('a1000000-0000-4000-8000-000000000005', 'Nila', 'Night Owls'),
  ('b2000000-0000-4000-8000-000000000001', 'Rohan', 'Early Birds'),
  ('b2000000-0000-4000-8000-000000000002', 'Sana', 'Early Birds'),
  ('b2000000-0000-4000-8000-000000000003', 'Tarun', 'Early Birds'),
  ('b2000000-0000-4000-8000-000000000004', 'Uma', 'Early Birds'),
  ('b2000000-0000-4000-8000-000000000005', 'Vikram', 'Early Birds');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
  lower(name) || '@squadfit.test', crypt('squadfit-demo', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from seed_players
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now(), now()
from auth.users u join seed_players p on p.id = u.id
where not exists (select 1 from auth.identities i where i.user_id = u.id);

insert into profiles (id, display_name, age, height_cm, weight_kg, goal_text)
select id, name, 21, 170, 65, 'Stay consistent' from seed_players
on conflict (id) do nothing;

insert into teams (name, admin_id)
select distinct on (team) team, id from seed_players order by team, id
on conflict do nothing;

insert into team_members (team_id, user_id)
select t.id, p.id from seed_players p join teams t on t.name = p.team
on conflict do nothing;

-- Lets the app start a short week (3-minute days).
update app_settings set demo_mode = true;

drop table seed_players;
