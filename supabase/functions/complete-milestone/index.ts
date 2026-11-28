/**
 * Records a finished daily milestone. The database checks that all 5 exercises
 * passed their timing / Health Connect rules and assigns the finish rank.
 *
 * On-chain (not built yet): this is where the oracle key will call the program's
 * complete_milestone, whose rank then becomes the source of truth.
 */
import { HttpError, admin, serve } from '../_shared/http.ts';

serve(async ({ userId }) => {
  const { data, error } = await admin().rpc('record_completion', { p_user_id: userId });
  if (error) throw new HttpError(409, error.message);
  return { completion: data };
});
