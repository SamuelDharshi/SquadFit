import { HttpError, admin, serve } from '../_shared/http.ts';
import { settle } from '../_shared/settlement.ts';

serve(async ({ db, body }) => {
  const squadId = body.squadId;
  const week = body.week as number;
  if (typeof squadId !== 'string' || !Number.isInteger(week)) {
    throw new HttpError(400, 'squad_id_and_week_required');
  }

  // Read as the caller: RLS returns nothing unless they are in the squad.
  const { data: squad } = await db.from('squads').select('*').eq('id', squadId).maybeSingle();
  if (!squad) throw new HttpError(403, 'not_a_member');

  const service = admin();
  const { data: done } = await service
    .from('settlements')
    .select('result')
    .match({ squad_id: squadId, week })
    .maybeSingle();
  if (done) return { result: done.result, alreadySettled: true };

  if (week !== squad.current_week) throw new HttpError(409, 'wrong_week');
  const deadline = Date.parse(squad.week_started_at) + squad.week_length_seconds * 1000;
  if (Date.now() < deadline) throw new HttpError(409, 'before_deadline');

  // Retried once in case a stake landed between the read and the write.
  for (let attempt = 0; ; attempt++) {
    const [pledges, vouches, progress] = await Promise.all([
      service.from('pledges').select('id, user_id, amount').match({ squad_id: squadId, week }),
      service
        .from('vouches')
        .select('id, voucher_id, member_id, amount')
        .match({ squad_id: squadId, week }),
      service.rpc('weekly_progress', { p_squad_id: squadId }),
    ]);
    const readError = pledges.error ?? vouches.error ?? progress.error;
    if (readError) throw readError;

    const rows = progress.data as { user_id: string; total: number }[];
    const result = settle({
      goalTarget: squad.goal_target,
      pledges: pledges.data!.map((p) => ({ id: p.id, userId: p.user_id, amount: Number(p.amount) })),
      vouches: vouches.data!.map((v) => ({
        id: v.id,
        voucherId: v.voucher_id,
        memberId: v.member_id,
        amount: Number(v.amount),
      })),
      progress: Object.fromEntries(rows.map((r) => [r.user_id, Number(r.total)])),
    });

    const { data, error } = await service.rpc('apply_settlement', {
      p_squad_id: squadId,
      p_week: week,
      p_result: result,
    });
    if (!error) return { result: data, alreadySettled: false };
    if (error.message !== 'stale_settlement' || attempt > 0) {
      throw new HttpError(409, error.message);
    }
  }
});
