/**
 * End-to-end check against a real project that has seed.sql loaded.
 * Creates a temporary one-minute squad and never touches "Hostel B".
 * Usage: node tests/smoke-hosted.mjs   (reads ../app/.env)
 * Prints the SQL that removes what it created.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync(new URL('../../app/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);

let failures = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
};

async function signIn(name) {
  const db = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.auth.signInWithPassword({
    email: `${name}@squadfit.test`,
    password: 'squadfit-demo',
  });
  if (error) throw new Error(`sign in ${name}: ${error.message}`);
  return { db, id: data.user.id };
}

async function fn(user, name, body) {
  const { data, error } = await user.db.functions.invoke(name, { body });
  if (!error) return { data };
  const detail = await error.context?.json?.().catch(() => null);
  return { error: detail?.error ?? detail?.message ?? error.message };
}

const priya = await signIn('priya');
const ravi = await signIn('ravi');
check('demo accounts sign in', true);

const seeded = await priya.db.from('squads').select('id, current_week').eq('name', 'Hostel B');
check('Hostel B visible and unsettled', seeded.data?.[0]?.current_week === 1);
const seedProgress = await fn(priya, 'weekly-progress', { squadId: seeded.data?.[0]?.id });
check(
  'weekly-progress shows Ravi at 42,000',
  Number(seedProgress.data?.members.find((m) => m.display_name === 'Ravi')?.total) === 42000,
  seedProgress.error,
);

const created = await priya.db.rpc('create_squad', {
  p_name: 'Smoke test',
  p_goal_type: 'steps',
  p_goal_target: 1000,
  p_pledge_amount: 2,
  p_week_length_seconds: 60,
  p_timezone: 'UTC',
});
check('create squad', !created.error, created.error?.message);
const squad = created.data;

let pings = 0;
const channel = priya.db
  .channel('smoke')
  .on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'squad_pings', filter: `squad_id=eq.${squad.id}` },
    () => pings++,
  );
await new Promise((resolve) => channel.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
await new Promise((resolve) => setTimeout(resolve, 3000));

const joined = await ravi.db.rpc('join_squad', { p_invite_code: squad.invite_code });
check('second member joins by code', !joined.error, joined.error?.message);
for (const u of [priya, ravi]) {
  const r = await u.db.rpc('place_pledge', { p_squad_id: squad.id });
  check('pledge', !r.error, r.error?.message);
}
const v = await priya.db.rpc('place_vouch', { p_squad_id: squad.id, p_member_id: ravi.id, p_amount: 1 });
check('vouch', !v.error, v.error?.message);
const back = await ravi.db.rpc('place_vouch', { p_squad_id: squad.id, p_member_id: priya.id, p_amount: 1 });
check('reciprocal vouch rejected', back.error?.message === 'reciprocal', back.error?.message);

const today = new Date().toISOString().slice(0, 10);
const day = (steps) => ({ days: [{ date: today, steps, workouts: 0, source: 'health_connect' }] });
const synced = await fn(priya, 'sync-activity', day(1500));
check('sync-activity saves steps', synced.data?.saved.length === 1, synced.error);
const huge = await fn(ravi, 'sync-activity', day(50000));
check('sync-activity flags over-cap day', huge.data?.flagged.length === 1, huge.error);

const early = await fn(priya, 'settle-week', { squadId: squad.id, week: 1 });
check('settle refused before deadline', early.error === 'before_deadline', early.error);

console.log('waiting for the one-minute week to end...');
await new Promise((resolve) => setTimeout(resolve, 65_000));

const settled = await fn(priya, 'settle-week', { squadId: squad.id, week: 1 });
const result = settled.data?.result;
check('settle-week succeeds', !!result, settled.error);
// Ravi's pledge (2) plus half of Priya's vouch (0.5).
check('pool is 2.5', result?.pool === 2.5, String(result?.pool));
const again = await fn(priya, 'settle-week', { squadId: squad.id, week: 1 });
check('settling twice is a no-op', again.data?.alreadySettled === true, again.error);
check('realtime delivered updates', pings > 0, `${pings} events`);

for (const tool of ['get_my_steps_today', 'get_squad_status', 'get_next_workout']) {
  const r = await fn(ravi, 'coach-tools', { tool, today });
  check(`coach-tools ${tool}`, !!r.data, r.error);
}

await priya.db.removeChannel(channel);
console.log(`\nCLEANUP SQL:
delete from squads where id = '${squad.id}';
delete from streaks where user_id in ('${priya.id}','${ravi.id}');
delete from daily_activity where date = '${today}' and user_id in ('${priya.id}','${ravi.id}');
delete from activity_flags where user_id = '${ravi.id}';`);
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
