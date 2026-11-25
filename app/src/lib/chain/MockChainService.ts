import { callFunction, supabase } from '../supabase';
import type {
  ChainService,
  MemberProgress,
  NewSquad,
  SettlementSummary,
  Squad,
  Streak,
} from './ChainService';

/**
 * Off-chain stand-in: Supabase holds the pledges and vouches, the database
 * enforces the rules, and the `settle-week` function pays out. No real money.
 */
export class MockChainService implements ChainService {
  private async userId(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('not_authenticated');
    return data.session.user.id;
  }

  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  async connect() {
    const userId = await this.userId();
    const address = `MOCK${userId.replace(/-/g, '')}`;
    const { error } = await supabase
      .from('profiles')
      .update({ wallet_address: address })
      .eq('id', userId);
    if (error) throw new Error(error.message);
    return address;
  }

  createSquad(input: NewSquad) {
    return this.rpc<Squad>('create_squad', {
      p_name: input.name,
      p_goal_type: input.goalType,
      p_goal_target: input.goalTarget,
      p_pledge_amount: input.pledgeAmount,
      p_week_length_seconds: input.weekLengthSeconds,
      p_timezone: input.timezone,
    });
  }

  joinSquad(inviteCode: string) {
    return this.rpc<Squad>('join_squad', { p_invite_code: inviteCode });
  }

  async pledge(squadId: string) {
    await this.rpc('place_pledge', { p_squad_id: squadId });
  }

  async vouch(squadId: string, memberId: string, amount: number) {
    await this.rpc('place_vouch', {
      p_squad_id: squadId,
      p_member_id: memberId,
      p_amount: amount,
    });
  }

  async reportProgress(squadId: string) {
    const { members } = await callFunction<{ members: MemberProgress[] }>('weekly-progress', {
      squadId,
    });
    return members.map((m) => ({ ...m, total: Number(m.total) }));
  }

  async settleWeek(squadId: string, week: number) {
    const { result } = await callFunction<{ result: SettlementSummary }>('settle-week', {
      squadId,
      week,
    });
    return result;
  }

  async claim(squadId: string, week: number) {
    // The mock pays out at settlement, so claiming only reports the amount.
    const userId = await this.userId();
    const [pledges, vouches] = await Promise.all([
      supabase.from('pledges').select('payout').match({ squad_id: squadId, week, user_id: userId }),
      supabase
        .from('vouches')
        .select('payout')
        .match({ squad_id: squadId, week, voucher_id: userId }),
    ]);
    const error = pledges.error ?? vouches.error;
    if (error) throw new Error(error.message);
    return [...pledges.data!, ...vouches.data!].reduce((sum, r) => sum + Number(r.payout ?? 0), 0);
  }

  async getStreak(userId: string): Promise<Streak> {
    const { data, error } = await supabase
      .from('streaks')
      .select('current_streak, best_streak, weeks_completed')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ?? { current_streak: 0, best_streak: 0, weeks_completed: 0 };
  }
}
