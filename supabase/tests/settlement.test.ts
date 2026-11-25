import { describe, expect, it } from 'vitest';
import {
  checkVouch,
  nextStreak,
  settle,
  toMicro,
  type SettlementInput,
  type SettlementResult,
} from '../functions/_shared/settlement';

const pledge = (userId: string, amount = 2) => ({ id: `p-${userId}`, userId, amount });
const vouch = (voucherId: string, memberId: string, amount = 1) => ({
  id: `v-${voucherId}-${memberId}`,
  voucherId,
  memberId,
  amount,
});
const payoutOf = (r: SettlementResult, userId: string) =>
  r.pledges.find((p) => p.userId === userId)!.payout;

/** Money in must equal money out: winners' payouts, voucher payouts, nothing else. */
function expectConserved(input: SettlementInput, r: SettlementResult) {
  const locked = [...input.pledges, ...input.vouches].reduce((s, x) => s + toMicro(x.amount), 0);
  const paid = [...r.pledges, ...r.vouches].reduce((s, x) => s + toMicro(x.payout), 0);
  expect(paid).toBe(locked);
}

describe('settle', () => {
  it('all hit: everything is returned, no pool', () => {
    const input = {
      goalTarget: 100,
      pledges: [pledge('a'), pledge('b')],
      vouches: [vouch('a', 'b')],
      progress: { a: 100, b: 500 },
    };
    const r = settle(input);
    expect(r.pool).toBe(0);
    expect(r.pledges.map((p) => [p.status, p.payout])).toEqual([
      ['returned', 2],
      ['returned', 2],
    ]);
    expect(r.vouches[0]).toMatchObject({ status: 'returned', payout: 1 });
    expectConserved(input, r);
  });

  it('one miss with a voucher: pledge and half the vouch are redistributed 80/20', () => {
    const input = {
      goalTarget: 50_000,
      pledges: [pledge('priya'), pledge('ravi'), pledge('arjun'), pledge('meera')],
      vouches: [vouch('priya', 'ravi'), vouch('arjun', 'meera')],
      progress: { priya: 52_000, ravi: 42_000, arjun: 61_000, meera: 50_000 },
    };
    const r = settle(input);
    expect(r.pool).toBe(2.5);
    expect(r.pledges.find((p) => p.userId === 'ravi')).toMatchObject({
      status: 'forfeited',
      payout: 0,
    });
    // 80% of 2.5 = 2.0 split three ways.
    expect([payoutOf(r, 'arjun'), payoutOf(r, 'meera'), payoutOf(r, 'priya')]).toEqual([
      2.666667, 2.666667, 2.666666,
    ]);
    expect(r.vouches).toEqual([
      expect.objectContaining({ voucherId: 'priya', status: 'slashed', payout: 0.5 }),
      expect.objectContaining({ voucherId: 'arjun', status: 'returned', payout: 1.5 }),
    ]);
    expectConserved(input, r);
  });

  it('splits the voucher share pro-rata by stake', () => {
    const input = {
      goalTarget: 10,
      pledges: [pledge('w'), pledge('l', 10)],
      vouches: [vouch('x', 'w', 3), vouch('y', 'w', 1)],
      progress: { w: 10, l: 0 },
    };
    const r = settle(input);
    expect(r.vouches.map((v) => v.payout)).toEqual([4.5, 1.5]);
    expect(payoutOf(r, 'w')).toBe(10);
    expectConserved(input, r);
  });

  it('gives the voucher share to winners when no one vouched for a winner', () => {
    const input = {
      goalTarget: 10,
      pledges: [pledge('w'), pledge('l')],
      vouches: [],
      progress: { w: 10 },
    };
    expect(payoutOf(settle(input), 'w')).toBe(4);
  });

  it('all miss: refunds pledges and vouches in full', () => {
    const input = {
      goalTarget: 10,
      pledges: [pledge('a'), pledge('b')],
      vouches: [vouch('a', 'b')],
      progress: { a: 9 },
    };
    const r = settle(input);
    expect(r.refundedAll).toBe(true);
    expect(r.pledges.every((p) => p.status === 'returned' && p.payout === 2 && !p.hit)).toBe(true);
    expect(r.vouches[0]).toMatchObject({ status: 'returned', payout: 1 });
    expectConserved(input, r);
  });

  it('rounds to 6 decimals and never loses or creates a micro-unit', () => {
    const input = {
      goalTarget: 1,
      pledges: [pledge('a'), pledge('b'), pledge('c'), pledge('d', 0.000001)],
      vouches: [vouch('a', 'd', 0.000003), vouch('x', 'a', 0.333333), vouch('y', 'b', 0.666667)],
      progress: { a: 1, b: 1, c: 1 },
    };
    const r = settle(input);
    for (const x of [...r.pledges, ...r.vouches]) {
      expect(x.payout).toBe(Number(x.payout.toFixed(6)));
    }
    // Odd micro-unit stays with the voucher.
    expect(r.vouches[0].payout).toBe(0.000002);
    expectConserved(input, r);
  });
});

describe('checkVouch', () => {
  const base = {
    now: new Date('2026-11-27T00:00:00Z'),
    deadline: new Date('2026-11-28T00:00:00Z'),
    existing: [{ voucherId: 'a', memberId: 'b' }],
  };

  it('rejects a reciprocal vouch in the same week', () => {
    expect(checkVouch({ ...base, voucherId: 'b', memberId: 'a' })).toBe('reciprocal');
  });
  it('rejects self, duplicate and late vouches', () => {
    expect(checkVouch({ ...base, voucherId: 'a', memberId: 'a' })).toBe('self_vouch');
    expect(checkVouch({ ...base, voucherId: 'a', memberId: 'b' })).toBe('duplicate');
    expect(checkVouch({ ...base, voucherId: 'c', memberId: 'a', now: base.deadline })).toBe(
      'after_deadline',
    );
  });
  it('allows an unrelated vouch', () => {
    expect(checkVouch({ ...base, voucherId: 'c', memberId: 'a' })).toBeNull();
  });
});

describe('nextStreak', () => {
  it('adds one on a hit and resets on a miss, keeping the best', () => {
    const hit = nextStreak({ current: 2, best: 2, weeksCompleted: 5 }, true);
    expect(hit).toEqual({ current: 3, best: 3, weeksCompleted: 6 });
    expect(nextStreak(hit, false)).toEqual({ current: 0, best: 3, weeksCompleted: 6 });
  });
});
