/**
 * Creates (or updates) SquadFit's ElevenLabs agent and fills supabase/functions/.env.
 * Reads ELEVENLABS_API_KEY from ./.env or supabase/functions/.env. Never prints it.
 * Usage: node web/setup-elevenlabs.mjs [voiceId]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRETS = `${ROOT}supabase/functions/.env`;
const NAME = 'SquadFit Coach';

const readEnv = (path) =>
  Object.fromEntries(
    (existsSync(path) ? readFileSync(path, 'utf8') : '')
      .split(/\r?\n/)
      .filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
      .map((l) => {
        const at = l.indexOf('=');
        return [l.slice(0, at).trim(), l.slice(at + 1).trim().replace(/^["']|["']$/g, '')];
      }),
  );

const local = readEnv(SECRETS);
const key = readEnv(`${ROOT}.env`).ELEVENLABS_API_KEY || local.ELEVENLABS_API_KEY;
if (!key) throw new Error('No ELEVENLABS_API_KEY found');
const voiceId = process.argv[2] || local.ELEVENLABS_VOICE_ID;

async function api(path, options = {}) {
  const res = await fetch(`https://api.elevenlabs.io${path}`, {
    ...options,
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(body).slice(0, 400)}`);
  return body;
}

const tool = (name, description) => ({
  type: 'client',
  name,
  description,
  expects_response: true,
  response_timeout_secs: 15,
});

const PROMPT = `# Personality
You are SquadFit's coach: upbeat, direct and brief.

# Environment
You talk by voice to someone in a SquadFit team of 5 to 8. Each member deposits test USDC for the
week. Every day there are five exercises and the first five in the team to finish score points.
The team's top scorer wins the pot plus a bonus, and the best team wins a prize for every member.

# Tone
- One or two short sentences at a time.
- Encouraging, never shaming.

# Goal
1. Tell the user where they stand, using the tools for every number. Never guess a number.
2. Remind them to deposit if the next week is open and they have not.
3. When guiding a workout, read one set at a time and wait for them.

# Rules
- No real money moves yet. Do not say they will earn money.
- Do not give medical advice. If they mention pain or feeling unwell, tell them to stop.`;

const agent = {
  name: NAME,
  conversation_config: {
    agent: {
      first_message: 'Hey, coach here. Want to know where you stand, or start a workout?',
      language: 'en',
      prompt: {
        prompt: PROMPT,
        llm: 'gemini-3.5-flash',
        tools: [
          tool('get_my_steps_today', "The user's steps and workouts today."),
          tool(
            'get_squad_status',
            "The user's team: week number, each member's points, and whether next week's deposit is open.",
          ),
          tool('get_next_workout', 'The workout or recipe plan the user imported most recently.'),
        ],
      },
    },
    ...(voiceId ? { tts: { voice_id: voiceId } } : {}),
  },
  platform_settings: {
    // Connections need a token from our server, so strangers cannot spend the quota.
    auth: { enable_auth: true },
    call_limits: { daily_limit: 100 },
  },
};

if (voiceId) {
  const voice = await api(`/v1/voices/${voiceId}`).catch((e) => ({ error: e.message }));
  console.log(voice.error ? `Voice check failed: ${voice.error}` : `Voice: ${voice.name}`);
}

const { agents } = await api(`/v1/convai/agents?search=${encodeURIComponent(NAME)}`);
let agentId = agents.find((a) => a.name === NAME)?.agent_id;
if (agentId) {
  await api(`/v1/convai/agents/${agentId}`, { method: 'PATCH', body: JSON.stringify(agent) });
  console.log('Updated agent', agentId);
} else {
  ({ agent_id: agentId } = await api('/v1/convai/agents/create', {
    method: 'POST',
    body: JSON.stringify(agent),
  }));
  console.log('Created agent', agentId);
}

const saved = await api(`/v1/convai/agents/${agentId}`);
console.log(
  'Tools:',
  (saved.conversation_config.agent.prompt.tools ?? []).map((t) => t.name).join(', ') ||
    `ids ${saved.conversation_config.agent.prompt.tool_ids?.length ?? 0}`,
);
console.log('Auth required:', saved.platform_settings?.auth?.enable_auth);

const next = {
  ...local,
  ELEVENLABS_API_KEY: key,
  ELEVENLABS_AGENT_ID: agentId,
  ELEVENLABS_VOICE_ID: voiceId ?? '',
};
writeFileSync(
  SECRETS,
  '# Server-only secrets. Git-ignored.\n' +
    Object.entries(next)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') +
    '\n',
);
console.log(
  'Saved to supabase/functions/.env:',
  Object.entries(next)
    .map(([k, v]) => `${k} ${v ? '(set)' : '(empty)'}`)
    .join(', '),
);
