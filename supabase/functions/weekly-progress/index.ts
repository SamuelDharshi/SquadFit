import { HttpError, serve } from '../_shared/http.ts';

serve(async ({ db, body }) => {
  if (typeof body.squadId !== 'string') throw new HttpError(400, 'squad_id_required');
  const { data, error } = await db.rpc('weekly_progress', { p_squad_id: body.squadId });
  if (error) throw new HttpError(403, error.message);
  return { members: data };
});
