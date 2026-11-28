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
  /** Publishes this week's totals (the database copy needs no write) and returns them. */
  reportProgress(squadId: string): Promise<MemberProgress[]>;
  settleWeek(squadId: string, week: number): Promise<SettlementSummary>;
  /** The caller's total payout for a settled week. */
  claim(squadId: string, week: number): Promise<number>;
  getStreak(userId: string): Promise<Streak>;
}
