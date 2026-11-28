/**
 * Read-mostly health check of the live project and the voice coach.
 * `reminder_audio` makes one short ElevenLabs speech clip (a few credits).
 * Usage: node tests/health-check.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const readEnv = (path) =>
  Object.fromEntries(
    readFileSync(new URL(path, import.meta.url), 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
  );
const app = readEnv('../../app/.env');
const secrets = readEnv('../functions/.env');

const db = createClient(app.EXPO_PUBLIC_SUPABASE_URL, app.EXPO_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});
const line = (ok, label, detail = '') =>
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);

const auth = await db.auth.signInWithPassword({ email: 'priya@squadfit.test', password: 'squadfit-demo' });
line(!auth.error, 'sign in', auth.error?.message);

async function fn(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return { data };
  const detail = await error.context?.json?.().catch(() => null);
  return { error: `${error.context?.status ?? ''} ${detail?.error ?? detail?.message ?? error.message}` };
}

const squads = await db.from('squads').select('id, name, current_week');
line(!squads.error, 'database: squads', squads.error?.message ?? JSON.stringify(squads.data.map((s) => `${s.name} week ${s.current_week}`)));
const templates = await db.from('milestone_templates').select('position', { count: 'exact', head: true });
line(templates.count === 30, 'database: milestone schedule', `${templates.count} exercises`);
const week = await db.rpc('current_season_week');
line(!week.error, 'database: season week', week.error?.message ?? `week ${week.data.id}`);

const progress = await fn('weekly-progress', { squadId: squads.data?.[0]?.id });
line(!!progress.data, 'function: weekly-progress', progress.error);
const sync = await fn('sync-activity', { days: [] });
line(sync.error?.includes('invalid_days'), 'function: sync-activity responds', sync.error);
const settle = await fn('settle-week', {});
line(settle.error?.includes('required'), 'function: settle-week responds', settle.error);
const plan = await fn('import-plan', { url: 'nonsense' });
line(plan.error?.includes('invalid_url'), 'function: import-plan responds', plan.error);
const milestone = await fn('complete-milestone', {});
line(/exercises_unfinished|rest_day|already_completed/.test(milestone.error ?? ''), 'function: complete-milestone responds', milestone.error);

for (const tool of ['get_my_steps_today', 'get_squad_status', 'get_next_workout']) {
  const r = await fn('coach-tools', { tool });
  line(!!r.data, `coach tool: ${tool}`, r.error);
}
const token = await fn('coach-tools', { tool: 'conversation_token' });
line(!!token.data?.token, 'voice: conversation token', token.error);
const audio = await fn('coach-tools', { tool: 'reminder_audio' });
line(!!audio.data?.audio_base64, 'voice: spoken reminder', audio.error ?? `${audio.data.audio_base64.length} characters of audio`);

// What ElevenLabs itself recorded.
const api = async (path) => {
  const res = await fetch(`https://api.elevenlabs.io${path}`, { headers: { 'xi-api-key': secrets.ELEVENLABS_API_KEY } });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const sub = await api('/v1/user/subscription');
line(sub.status === 200, 'ElevenLabs account', sub.status === 200 ? `${sub.body.tier}, ${sub.body.character_count}/${sub.body.character_limit} characters used` : JSON.stringify(sub.body).slice(0, 200));
const list = await api(`/v1/convai/conversations?agent_id=${secrets.ELEVENLABS_AGENT_ID}&page_size=6`);
console.log(`conversations: http ${list.status}, ${list.body.conversations?.length ?? 0} found`);
for (const c of list.body.conversations ?? []) {
  const d = (await api(`/v1/convai/conversations/${c.conversation_id}`)).body;
  const meta = d.metadata ?? {};
  console.log(
    `  ${new Date((c.start_time_unix_secs ?? 0) * 1000).toISOString()} status=${c.status} secs=${c.call_duration_secs} messages=${c.message_count} reason="${meta.termination_reason ?? ''}" error=${JSON.stringify(meta.error ?? null).slice(0, 300)}`,
  );
}
process.exit(0);
