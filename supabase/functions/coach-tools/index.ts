/**
 * Backs the ElevenLabs agent's client tools, and holds the two calls that need
 * the ElevenLabs API key (conversation token and reminder audio).
 */
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { HttpError, env, serve, type Ctx } from '../_shared/http.ts';

const today = (body: Ctx['body']) =>
  typeof body.today === 'string' ? body.today : new Date().toISOString().slice(0, 10);

async function myStepsToday({ db, userId, body }: Ctx) {
  const { data } = await db
    .from('daily_activity')
    .select('steps, workouts')
    .match({ user_id: userId, date: today(body) })
    .maybeSingle();
  return { steps: data?.steps ?? 0, workouts: data?.workouts ?? 0 };
}

interface Member {
  user_id: string;
  display_name: string;
  total: number;
}

async function squadStatus({ db, userId }: Ctx) {
  const { data: squads, error } = await db.from('squads').select('*');
  if (error) throw error;
  return {
    squads: await Promise.all(
      (squads ?? []).map(async (s) => {
        const [progress, pledges, vouches] = await Promise.all([
          db.rpc('weekly_progress', { p_squad_id: s.id }),
          db.from('pledges').select('user_id').match({ squad_id: s.id, week: s.current_week }),
          db
            .from('vouches')
            .select('voucher_id, member_id, amount')
            .match({ squad_id: s.id, week: s.current_week }),
        ]);
        const members = (progress.data ?? []) as Member[];
        const name = (id: string) =>
          members.find((m) => m.user_id === id)?.display_name ?? 'someone';
        const deadline = Date.parse(s.week_started_at) + s.week_length_seconds * 1000;
        return {
          squad: s.name as string,
          goal_target: s.goal_target as number,
          goal_type: s.goal_type as string,
          seconds_left: Math.max(0, Math.round((deadline - Date.now()) / 1000)),
          members: members.map((m) => ({
            name: m.display_name,
            is_you: m.user_id === userId,
            done: Number(m.total),
            short_by: Math.max(0, s.goal_target - Number(m.total)),
            pledged_usdc: pledges.data?.some((p) => p.user_id === m.user_id)
              ? Number(s.pledge_amount)
              : 0,
            vouched_by: (vouches.data ?? [])
              .filter((v) => v.member_id === m.user_id)
              .map((v) => ({ name: name(v.voucher_id), usdc: Number(v.amount) })),
          })),
        };
      }),
    ),
  };
}

async function nextWorkout({ db, userId }: Ctx) {
  const { data } = await db
    .from('workout_plans')
    .select('plan_json')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { plan: data.plan_json } : { plan: null, message: 'No plan imported yet.' };
}

async function conversationToken() {
  const agent = encodeURIComponent(env('ELEVENLABS_AGENT_ID'));
  const res = await fetch(
    `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${agent}`,
    { headers: { 'xi-api-key': env('ELEVENLABS_API_KEY') } },
  );
  if (!res.ok) throw new HttpError(502, 'elevenlabs_failed');
  return { token: (await res.json()).token };
}

async function reminderAudio(ctx: Ctx) {
  const { squads } = await squadStatus(ctx);
  const squad = squads[0];
  const me = squad?.members.find((m) => m.is_you);
  let message = 'Time to move. Join a squad to put something on the line this week.';
  if (squad && me) {
    const backers = me.vouched_by.map((v) => `${v.name} has ${v.usdc} USDC on you.`).join(' ');
    message = me.short_by
      ? `${me.name}, you're ${me.short_by} ${squad.goal_type} short in ${squad.squad}. ${backers}`
      : `Nice work ${me.name}, you've hit this week's goal in ${squad.squad}.`;
  }
  return await speak(message);
}

/** Reads out one of today's exercises, taken from the stored schedule. */
async function exerciseAudio({ db, body }: Ctx) {
  const { data: week, error } = await db.rpc('current_season_week');
  if (error) throw error;
  const day = Math.floor((Date.now() - Date.parse(week.starts_at)) / 1000 / week.day_seconds);
  const { data: exercise } = await db
    .from('milestone_templates')
    .select('name, kind')
    .match({ day_index: day, position: Number(body.position) })
    .maybeSingle();
  if (!exercise) throw new HttpError(404, 'unknown_exercise');
  const cue = exercise.kind === 'hold' ? 'Hold it until the timer ends.' : 'Go when you are ready.';
  return await speak(`Next up: ${exercise.name}. ${cue}`);
}

/** Callers build the sentence here, so no endpoint voices arbitrary text. */
async function speak(message: string) {
  const voice = Deno.env.get('ELEVENLABS_VOICE_ID') || 'JBFqnCBsd6RMkjVDRZzb';
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, model_id: 'eleven_flash_v2_5' }),
    },
  );
  if (!res.ok) throw new HttpError(502, 'elevenlabs_failed');
  return { text: message, audio_base64: encodeBase64(new Uint8Array(await res.arrayBuffer())) };
}

const tools: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  get_my_steps_today: myStepsToday,
  get_squad_status: squadStatus,
  get_next_workout: nextWorkout,
  conversation_token: conversationToken,
  reminder_audio: reminderAudio,
  exercise_audio: exerciseAudio,
};

serve(async (ctx) => {
  const tool = tools[String(ctx.body.tool)];
  if (!tool) throw new HttpError(400, 'unknown_tool');
  return await tool(ctx);
});
