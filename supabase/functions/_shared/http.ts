import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export class HttpError extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code);
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(503, `${name.toLowerCase()}_not_configured`);
  return value;
}

/** Bypasses RLS. Only use after checking what the caller is allowed to do. */
export const admin = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

export interface Ctx {
  /** Client acting as the signed-in caller, so RLS applies. */
  db: SupabaseClient;
  userId: string;
  body: Record<string, unknown>;
}

export function serve(handler: (ctx: Ctx) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      const authorization = req.headers.get('Authorization') ?? '';
      const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      });
      const { data, error } = await db.auth.getUser(authorization.replace(/^Bearer /i, ''));
      if (error || !data.user) throw new HttpError(401, 'not_authenticated');
      const body = await req.json().catch(() => ({}));
      return json(await handler({ db, userId: data.user.id, body }));
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'internal_error' }, 500);
    }
  });
}
