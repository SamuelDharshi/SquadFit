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

/** The caller's team and standing this week. Named for the agent's tool. */
async function teamStatus({ db, userId }: Ctx) {
  const [current, upcoming, membership] = await Promise.all([
    db.rpc('current_season_week'),
    db.rpc('next_season_week'),
    db.from('team_members').select('team_id, teams(name)').eq('user_id', userId).maybeSingle(),
  ]);
  if (current.error) throw current.error;
  const week = current.data;
  const next = upcoming.data?.id ? upcoming.data : null;
  const base = {
    week: week.week_no as number,
    deposit_open_for_week: (next?.week_no ?? null) as number | null,
  };
  if (!membership.data) return { ...base, team: null, deposited_next: false, members: [] };

  const teamId = membership.data.team_id;
  const [roster, finishes, paid] = await Promise.all([
    db.rpc('team_roster', { p_team_id: teamId }),
    db.from('daily_finishes').select('user_id, points').match({ season_id: week.id, team_id: teamId }),
    db.from('team_deposits').select('season_id').match({ user_id: userId }),
  ]);
  const members = ((roster.data ?? []) as { user_id: string; display_name: string }[])
    .map((m) => ({
      name: m.display_name,
      is_you: m.user_id === userId,
      points: (finishes.data ?? [])
        .filter((f) => f.user_id === m.user_id)
        .reduce((sum, f) => sum + f.points, 0),
    }))
    .sort((a, b) => b.points - a.points);
  return {
    ...base,
    team: (membership.data.teams as unknown as { name: string }).name,
    deposited_next: !!next && !!paid.data?.some((d) => d.season_id === next.id),
    members,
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
  const status = await teamStatus(ctx);
  const me = status.members.find((m) => m.is_you);
  let message = 'Time to move. Join a team to get in the race.';
  if (status.team && me) {
    const leader = status.members[0];
    message = status.deposit_open_for_week && !status.deposited_next
      ? `Deposit for week ${status.deposit_open_for_week} to stay in the race.`
      : leader.is_you
        ? `${me.name}, you lead ${status.team} with ${me.points} points. Keep going.`
        : `${me.name}, you have ${me.points} points. ${leader.name} leads ${status.team} with ${leader.points}.`;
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
    .match({ plan: ((week.week_no - 1) % 4) + 1, day_index: day, position: Number(body.position) })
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
  // No audio from ElevenLabs: send the words, and the device reads them out.
  if (!res.ok) {
    console.error('elevenlabs', res.status);
    return { text: message, audio_base64: null };
  }
  return { text: message, audio_base64: encodeBase64(new Uint8Array(await res.arrayBuffer())) };
}

const tools: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  get_my_steps_today: myStepsToday,
  get_squad_status: teamStatus,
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
