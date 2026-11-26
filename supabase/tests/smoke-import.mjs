/**
 * Imports one real page through the deployed import-plan function (uses a few
 * Firecrawl credits), prints the result and removes the saved plan.
 * Usage: node tests/smoke-import.mjs [url]
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync(new URL('../../app/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = process.argv[2] ?? 'https://www.nhs.uk/live-well/exercise/strength-exercises/';

const db = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});
const auth = await db.auth.signInWithPassword({
  email: 'priya@squadfit.test',
  password: 'squadfit-demo',
});
if (auth.error) throw auth.error;

const started = Date.now();
const { data, error } = await db.functions.invoke('import-plan', { body: { url } });
if (error) {
  const detail = await error.context?.json?.().catch(() => null);
  console.log('FAIL', detail?.error ?? error.message);
  process.exit(1);
}
const plan = data.plan.plan_json;
console.log(`PASS in ${Math.round((Date.now() - started) / 1000)}s: "${plan.title}" (${plan.kind})`);
for (const e of (plan.exercises ?? []).slice(0, 6)) {
  console.log(`  - ${e.name} | sets ${e.sets ?? '?'} | reps ${e.reps ?? '?'}`);
}
console.log(`  ${plan.exercises?.length ?? plan.ingredients?.length} items in total`);

const removed = await db.from('workout_plans').delete().eq('id', data.plan.id);
console.log(removed.error ? `could not delete test plan: ${removed.error.message}` : 'test plan deleted');
