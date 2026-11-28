/**
 * Records a finished daily milestone ON SOLANA. The database checks that all five
 * exercises passed their timing and Health Connect rules; the oracle tells the
 * teams program; the program assigns the position, points and bonuses.
 */
import { send, walletOf, web3 } from '../_shared/chain.ts';
import { HttpError, admin, serve } from '../_shared/http.ts';
import {
  chainTeamWeek,
  depositTeam,
  ensureTeam,
  ensureWeek,
  oracle,
  readWeek,
  teams,
} from '../_shared/team-chain.ts';

serve(async ({ userId }) => {
  const service = admin();
  const ready = await service.rpc('ready_to_complete', { p_user_id: userId });
  if (ready.error) throw new HttpError(409, ready.error.message);
  const { week_id: weekId, day } = ready.data[0];

  const week = await readWeek(weekId);
  await ensureWeek(week);
  const team = await depositTeam(userId, week.id);
  const address: web3.PublicKey = await ensureTeam(team);
  const member = await walletOf(userId);

  const before = await chainTeamWeek(address, week.chain_number);
  const index = before?.roster.findIndex((m: web3.PublicKey) => m.equals(member)) ?? -1;
  if (!before || index < 0) throw new HttpError(409, 'no_deposit');

  let signature: string | null = null;
  if (!(before.done[index] & (1 << day))) {
    // Last week's record, if the team raced it, for the comeback point.
    const last =
      week.week_no > 1 ? await chainTeamWeek(address, week.chain_number - 1) : null;
    const signer = oracle();
    try {
      signature = await send(
        [
          teams.complete({
            oracle: signer.publicKey,
            week: week.chain_number,
            team: address,
            member,
            day,
            previous: last ? teams.teamWeekAddress(address, week.chain_number - 1) : null,
          }),
        ],
        [signer],
      );
    } catch (error) {
      const text = String((error as Error).message);
      if (text.includes('TeamTooSmall')) throw new HttpError(409, 'team_too_small');
      if (text.includes('NoDeposit')) throw new HttpError(409, 'no_deposit');
      if (text.includes('WrongDay') || text.includes('WeekNotStarted')) {
        throw new HttpError(409, 'chain_clock_behind');
      }
      console.error(text);
      throw new HttpError(502, 'solana_failed');
    }
  }

  // The program's answer: position points for the day, plus any bonus.
  const after = (await chainTeamWeek(address, week.chain_number))!;
  const placed = after.dayPoints[index][day];
  const bonus = signature ? after.totals[index] - before.totals[index] - placed : 0;

  for (let attempt = 0; ; attempt++) {
    const { count } = await service
      .from('daily_finishes')
      .select('user_id', { count: 'exact', head: true })
      .match({ season_id: week.id, team_id: team.id, day_index: day });
    const rank = placed > 0 ? 6 - placed : Math.max(6, (count ?? 5) + 1);
    const { data, error } = await service
      .from('daily_finishes')
      .insert({
        season_id: week.id,
        team_id: team.id,
        day_index: day,
        user_id: userId,
        finish_rank: rank,
        points: placed + bonus,
        bonus,
        tx_signature: signature,
      })
      .select()
      .single();
    if (!error) return { completion: data };
    // Two teammates past fifth place can pick the same rank at once.
    if (attempt >= 3 || error.message.includes('season_id_user_id')) {
      throw new HttpError(409, 'already_completed');
    }
  }
});
