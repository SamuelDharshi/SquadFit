-- Demo data for LOCAL development only: four accounts with a known password.
-- Do not run against a public project.
--
-- Squad "Hostel B": a finished week (ready to settle) where Ravi is 8,000 steps
-- short and Priya vouched 1 USDC on him. Expected after settling: pool 2.5 USDC.

-- Hosted Supabase keeps pgcrypto (crypt, gen_salt) in the `extensions` schema.
set search_path = public, extensions;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  crypt('squadfit-demo', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from (values
  ('11111111-1111-4111-8111-111111111111'::uuid, 'priya@squadfit.test'),
  ('22222222-2222-4222-8222-222222222222'::uuid, 'ravi@squadfit.test'),
  ('33333333-3333-4333-8333-333333333333'::uuid, 'arjun@squadfit.test'),
  ('44444444-4444-4444-8444-444444444444'::uuid, 'meera@squadfit.test')
) as u(id, email);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text,
       jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@squadfit.test';

insert into profiles (id, display_name, age, height_cm, weight_kg, goal_text) values
  ('11111111-1111-4111-8111-111111111111', 'Priya', 20, 162, 55, 'Run 5 km without stopping'),
  ('22222222-2222-4222-8222-222222222222', 'Ravi', 21, 175, 74, 'Walk every day'),
  ('33333333-3333-4333-8333-333333333333', 'Arjun', 22, 180, 78, 'Build stamina'),
  ('44444444-4444-4444-8444-444444444444', 'Meera', 19, 158, 52, 'Stay consistent');

insert into squads (id, name, admin_id, goal_type, goal_target, pledge_amount, week_started_at, timezone, invite_code)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Hostel B', '11111111-1111-4111-8111-111111111111',
        'steps', 50000, 2, now() - interval '7 days 1 hour', 'UTC', 'hostelb');

insert into squad_members (squad_id, user_id)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', id from profiles;

-- Seven days of steps from the start of the week. Totals:
-- Priya 52,000 / Ravi 42,000 / Arjun 61,000 / Meera 54,000.
insert into daily_activity (user_id, date, steps, workouts, source)
select p.id,
       ((now() - interval '7 days 1 hour') at time zone 'UTC')::date + (d.i - 1)::int,
       d.steps,
       case when d.i in (2, 4, 6) then 1 else 0 end,
       'health_connect'
from profiles p
join (values
  ('Priya', array[7000, 8000, 7500, 6500, 8000, 7000, 8000]),
  ('Ravi',  array[6000, 5000, 7000, 4000, 6500, 7500, 6000]),
  ('Arjun', array[9000, 8500, 9000, 8000, 9500, 8000, 9000]),
  ('Meera', array[8000, 7500, 8000, 7500, 8000, 7000, 8000])
) as w(name, days) on w.name = p.display_name
cross join lateral unnest(w.days) with ordinality as d(steps, i);

insert into pledges (squad_id, user_id, week, amount)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', id, 1, 2 from profiles;

insert into vouches (squad_id, voucher_id, member_id, week, amount) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 1, 1),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444', 1, 1);

insert into workout_plans (user_id, source_url, title, plan_json) values
  ('22222222-2222-4222-8222-222222222222', 'https://example.com/beginner-full-body', 'Beginner full body',
   '{"kind":"workout","title":"Beginner full body","exercises":[
      {"name":"Bodyweight squat","sets":3,"reps":"12","rest_seconds":60,"notes":"Knees track over toes"},
      {"name":"Incline push-up","sets":3,"reps":"10","rest_seconds":60,"notes":""},
      {"name":"Plank","sets":3,"reps":"30 s","rest_seconds":45,"notes":"Keep hips level"}]}');

-- Demo project only: allow "Start demo week" from the app.
update app_settings set demo_mode = true;
