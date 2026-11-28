/**
 * Everything that will move money or write on-chain goes through this interface.
 * Screens must not write pledges, vouches or settlements any other way.
 */

export type GoalType = 'steps' | 'workouts';

export interface Squad {
  id: string;
  name: string;
  admin_id: string;
  goal_type: GoalType;
  goal_target: number;
  pledge_amount: number;
  week_length_seconds: number;
  current_week: number;
  week_started_at: string;
  invite_code: string;
}

export interface NewSquad {
  name: string;
  goalType: GoalType;
  goalTarget: number;
  pledgeAmount: number;
  weekLengthSeconds: number;
  timezone: string;
}

export interface MemberProgress {
  user_id: string;
  display_name: string;
  total: number;
}

export interface SettlementSummary {
  pool: number;
  refundedAll: boolean;
  claimable: { userId: string; amount: number }[];
  pledges: {
    userId: string;
    hit: boolean;
    status: 'returned' | 'forfeited';
    payout: number;
  }[];
  vouches: {
    voucherId: string;
    memberId: string;
    status: 'returned' | 'slashed';
    payout: number;
  }[];
}

export interface Streak {
  current_streak: number;
  best_streak: number;
  weeks_completed: number;
}

export interface ChainService {
  /** Connects a wallet and returns its address. */
  connect(): Promise<string>;
  createSquad(input: NewSquad): Promise<Squad>;
  joinSquad(inviteCode: string): Promise<Squad>;
  pledge(squadId: string): Promise<void>;
  vouch(squadId: string, memberId: string, amount: number): Promise<void>;
  /** This week's totals. They go on-chain when the week is settled. */
  reportProgress(squadId: string): Promise<MemberProgress[]>;
  settleWeek(squadId: string, week: number): Promise<SettlementSummary>;
  /** The wallet signs to take what a settled week owes it. Returns the signature. */
  claim(squadId: string, week: number): Promise<string>;
  getStreak(userId: string): Promise<Streak>;
}
