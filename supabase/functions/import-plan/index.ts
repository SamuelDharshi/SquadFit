import { HttpError, env, serve } from '../_shared/http.ts';
import { PLAN_PROMPT, PLAN_SCHEMA, isPublicHttpUrl, normalisePlan } from '../_shared/plan.ts';

serve(async ({ db, userId, body }) => {
  const url = String(body.url ?? '').trim();
  if (!isPublicHttpUrl(url)) throw new HttpError(400, 'invalid_url');

  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env('FIRECRAWL_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url,
      formats: [{ type: 'json', schema: PLAN_SCHEMA, prompt: PLAN_PROMPT }],
      onlyMainContent: true,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    console.error('firecrawl', res.status, await res.text());
    throw new HttpError(502, 'scrape_failed');
  }

  const plan = normalisePlan((await res.json())?.data?.json);
  if (!plan) throw new HttpError(422, 'no_plan_found');

  const { data, error } = await db
    .from('workout_plans')
    .insert({ user_id: userId, source_url: url, title: plan.title, plan_json: plan })
    .select()
    .single();
  if (error) throw error;
  return { plan: data };
});
