/**
 * SquadFit settlement rules. Pure TypeScript: no I/O, no runtime-specific APIs.
 * Shared by the `settle-week` edge function and the tests, and the reference
 * implementation for the on-chain program later.
 *
 * All money maths is done in integer micro-USDC (6 decimals).
 *
 * Choices made where the rules were silent:
 * - Only members who locked a pledge are settled (and have their streak updated).
 * - If winners exist but nobody vouched for a winner, the 20% voucher share goes
 *   to the winners, so no money is left behind.
 * - A slashed vouch loses floor(stake / 2); the odd micro-unit stays with the voucher.
 * - Rounding dust is handed out one micro-unit at a time (largest remainder,
 *   then lowest id), so total paid out always equals total locked.
 */

export const USDC_DECIMALS = 6;
const SCALE = 10 ** USDC_DECIMALS;
const VOUCHER_SHARE_PERCENT = 20;

export const toMicro = (amount: number): number => Math.round(amount * SCALE);
export const fromMicro = (micro: number): number => micro / SCALE;

export interface PledgeInput {
  id: string;
  userId: string;
  amount: number;
}

export interface VouchInput {
  id: string;
  voucherId: string;
  memberId: string;
  amount: number;
}

export interface SettlementInput {
  goalTarget: number;
  pledges: PledgeInput[];
  vouches: VouchInput[];
  /** userId -> total steps or workouts for the week. Missing means 0. */
  progress: Record<string, number>;
}

export interface PledgeResult {
  id: string;
  userId: string;
  hit: boolean;
  status: 'returned' | 'forfeited';
  payout: number;
}

export interface VouchResult {
  id: string;
  voucherId: string;
  memberId: string;
  status: 'returned' | 'slashed';
  payout: number;
}

export interface SettlementResult {
  pledges: PledgeResult[];
  vouches: VouchResult[];
  pool: number;
  refundedAll: boolean;
}

/** Split `total` micro-units in proportion to `weights`, losing nothing to rounding. */
function splitProRata(total: number, weights: { id: string; weight: number }[]): Map<string, number> {
  const shares = new Map<string, number>();
  const weightSum = weights.reduce((sum, w) => sum + BigInt(w.weight), 0n);
  if (weightSum === 0n) return shares;

  let handedOut = 0;
  const remainders = weights.map(({ id, weight }) => {
    // BigInt: total * weight can exceed Number.MAX_SAFE_INTEGER.
    const product = BigInt(total) * BigInt(weight);
    const share = Number(product / weightSum);
    shares.set(id, share);
    handedOut += share;
    return { id, remainder: product % weightSum };
  });

  remainders.sort((a, b) =>
    a.remainder === b.remainder ? (a.id < b.id ? -1 : 1) : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < total - handedOut; i++) {
    const { id } = remainders[i];
    shares.set(id, shares.get(id)! + 1);
  }
  return shares;
}

export function settle(input: SettlementInput): SettlementResult {
  const { goalTarget, pledges, vouches, progress } = input;
  const hit = new Map(pledges.map((p) => [p.userId, (progress[p.userId] ?? 0) >= goalTarget]));
  const winners = pledges.filter((p) => hit.get(p.userId));

  // No winners: everyone gets everything back.
  if (winners.length === 0) {
    return {
      refundedAll: true,
      pool: 0,
      pledges: pledges.map((p) => ({
        id: p.id,
        userId: p.userId,
        hit: false,
        status: 'returned',
        payout: p.amount,
      })),
      vouches: vouches.map((v) => ({
        id: v.id,
        voucherId: v.voucherId,
        memberId: v.memberId,
        status: 'returned',
        payout: v.amount,
      })),
    };
  }

  // A vouch on someone who never pledged is simply returned.
  const slashed = (v: VouchInput) => hit.get(v.memberId) === false;
  const slashAmount = (v: VouchInput) => Math.floor(toMicro(v.amount) / 2);

  const pool =
    pledges.filter((p) => !hit.get(p.userId)).reduce((s, p) => s + toMicro(p.amount), 0) +
    vouches.filter(slashed).reduce((s, v) => s + slashAmount(v), 0);

  const successfulVouches = vouches.filter((v) => hit.get(v.memberId) === true);
  const voucherPool = successfulVouches.length
    ? Math.floor((pool * VOUCHER_SHARE_PERCENT) / 100)
    : 0;

  const winnerShares = splitProRata(
    pool - voucherPool,
    winners.map((p) => ({ id: p.id, weight: 1 })),
  );
  const voucherShares = splitProRata(
    voucherPool,
    successfulVouches.map((v) => ({ id: v.id, weight: toMicro(v.amount) })),
  );

  return {
    refundedAll: false,
    pool: fromMicro(pool),
    pledges: pledges.map((p) => {
      const won = hit.get(p.userId)!;
      return {
        id: p.id,
        userId: p.userId,
        hit: won,
        status: won ? 'returned' : 'forfeited',
        payout: won ? fromMicro(toMicro(p.amount) + winnerShares.get(p.id)!) : 0,
      };
    }),
    vouches: vouches.map((v) => ({
      id: v.id,
      voucherId: v.voucherId,
      memberId: v.memberId,
      status: slashed(v) ? 'slashed' : 'returned',
      payout: slashed(v)
        ? fromMicro(toMicro(v.amount) - slashAmount(v))
        : fromMicro(toMicro(v.amount) + (voucherShares.get(v.id) ?? 0)),
    })),
  };
}

export type VouchRejection = 'self_vouch' | 'after_deadline' | 'reciprocal' | 'duplicate';

/** Returns why a new vouch must be rejected, or null if it is allowed. */
export function checkVouch(args: {
  voucherId: string;
  memberId: string;
  now: Date;
  deadline: Date;
  /** Vouches already placed in the same squad and week. */
  existing: { voucherId: string; memberId: string }[];
}): VouchRejection | null {
  const { voucherId, memberId, now, deadline, existing } = args;
  if (voucherId === memberId) return 'self_vouch';
  if (now >= deadline) return 'after_deadline';
  if (existing.some((v) => v.voucherId === memberId && v.memberId === voucherId)) return 'reciprocal';
  if (existing.some((v) => v.voucherId === voucherId && v.memberId === memberId)) return 'duplicate';
  return null;
}

export const nextStreak = (
  prev: { current: number; best: number; weeksCompleted: number },
  hit: boolean,
) => {
  const current = hit ? prev.current + 1 : 0;
  return {
    current,
    best: Math.max(prev.best, current),
    weeksCompleted: prev.weeksCompleted + (hit ? 1 : 0),
  };
};
