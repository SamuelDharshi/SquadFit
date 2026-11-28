import { linkWallet, signAndSend, squadCall } from '../onchain';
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
 * Money moves in the Solana programs; the member's wallet signs. Squads themselves
 * (names, invites, activity) stay in Supabase.
 */
export class SolanaChainService implements ChainService {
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
    return linkWallet(await this.userId());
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
    const signature = await signAndSend('prepare_pledge', { squadId });
    await squadCall('confirm_stake', { squadId, signature });
  }

  async vouch(squadId: string, memberId: string, amount: number) {
    const signature = await signAndSend('prepare_vouch', { squadId, memberId, amount });
    await squadCall('confirm_stake', { squadId, signature });
  }

  async reportProgress(squadId: string) {
    const { members } = await callFunction<{ members: MemberProgress[] }>('weekly-progress', {
      squadId,
    });
    return members.map((m) => ({ ...m, total: Number(m.total) }));
  }

  async settleWeek(squadId: string, week: number) {
    const { result } = await squadCall<{ result: SettlementSummary }>('settle', { squadId, week });
    return result;
  }

  async claim(squadId: string, week: number) {
    const signature = await signAndSend('prepare_claim', { squadId, week });
    await squadCall('confirm_claim', { squadId, week, signature });
    return signature;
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
