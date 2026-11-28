/**
 * Records a finished daily milestone ON SOLANA. The database checks that all five
 * exercises passed; the oracle tells the program; the program assigns the position
 * and points; the database then mirrors what the program said.
 */
import {
  completionFrom,
  connection,
  ensureWeek,
  oracle,
  program,
  readWeek,
  send,
  walletOf,
} from '../_shared/chain.ts';
import { HttpError, admin, serve } from '../_shared/http.ts';

serve(async ({ userId }) => {
  const service = admin();
  const ready = await service.rpc('ready_to_complete', { p_user_id: userId });
  if (ready.error) throw new HttpError(409, ready.error.message);
  const { week_id: weekId, day } = ready.data[0];

  const player = await walletOf(userId);
  const week = await ensureWeek(await readWeek(weekId));
  const signer = oracle();

  let signature: string;
  try {
    signature = await send(
      [program.completeMilestone({ oracle: signer.publicKey, week, player, day })],
      [signer],
    );
  } catch (error) {
    const text = String((error as Error).message);
    if (text.includes('AlreadyCompleted')) {
      // The chain has it but our copy does not (an earlier request died half way).
      const [latest] = await connection.getSignaturesForAddress(
        program.scoreAddress(week, player),
        { limit: 1 },
      );
      if (!latest) throw new HttpError(409, 'already_completed');
      signature = latest.signature;
    } else if (text.includes('WrongDay') || text.includes('WeekNotStarted')) {
      throw new HttpError(409, 'chain_clock_behind');
    } else {
      console.error(text);
      throw new HttpError(502, 'solana_failed');
    }
  }

  const result = await completionFrom(signature, player);
  if (!result) throw new HttpError(502, 'solana_result_missing');

  const { data, error } = await service.rpc('record_chain_completion', {
    p_user_id: userId,
    p_week_id: weekId,
    p_day: result.day,
    p_rank: result.rank,
    p_points: result.points,
    p_tx: signature,
  });
  if (error) throw new HttpError(409, error.message);
  return { completion: data };
});
