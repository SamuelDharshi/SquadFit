//! The settlement rules, with no accounts involved. Mirrors
//! supabase/functions/_shared/settlement.ts.

use crate::{Vouch, MAX_MEMBERS};

/// What each member can claim, and the size of the redistributed pool.
pub struct Outcome {
    pub claimable: [u64; MAX_MEMBERS],
    pub pool: u64,
}

/// Splits `total` by weight. Leftover units go one at a time to the largest
/// remainder, then the lowest position, so nothing is lost or created.
fn split(total: u64, weights: &[u64]) -> Vec<u64> {
    let sum: u128 = weights.iter().map(|w| u128::from(*w)).sum();
    if sum == 0 {
        return vec![0; weights.len()];
    }
    let mut shares = Vec::with_capacity(weights.len());
    let mut remainders = Vec::with_capacity(weights.len());
    for (i, weight) in weights.iter().enumerate() {
        let product = u128::from(total) * u128::from(*weight);
        shares.push((product / sum) as u64);
        remainders.push((product % sum, i));
    }
    remainders.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let leftover = total - shares.iter().sum::<u64>();
    for (_, i) in remainders.into_iter().take(leftover as usize) {
        shares[i] += 1;
    }
    shares
}

/// `pledged` and `hit` are bit masks over member positions.
pub fn settle(pledge: u64, pledged: u8, hit: u8, vouches: &[Vouch]) -> Outcome {
    let has = |mask: u8, i: u8| mask & (1 << i) != 0;
    let mut claimable = [0u64; MAX_MEMBERS];
    let winners: Vec<u8> = (0..MAX_MEMBERS as u8).filter(|i| has(pledged, *i) && has(hit, *i)).collect();

    // Nobody hit the goal: everything goes back.
    if winners.is_empty() {
        for i in 0..MAX_MEMBERS as u8 {
            if has(pledged, i) {
                claimable[i as usize] += pledge;
            }
        }
        for v in vouches {
            claimable[v.voucher as usize] += v.amount;
        }
        return Outcome { claimable, pool: 0 };
    }

    // Missed pledges, plus half (rounded down) of each vouch on someone who missed.
    let mut pool = 0u64;
    for i in 0..MAX_MEMBERS as u8 {
        if has(pledged, i) && !has(hit, i) {
            pool += pledge;
        }
    }
    let mut backing = Vec::new();
    for v in vouches {
        if has(pledged, v.member) && !has(hit, v.member) {
            let slashed = v.amount / 2;
            pool += slashed;
            claimable[v.voucher as usize] += v.amount - slashed;
        } else {
            claimable[v.voucher as usize] += v.amount;
            if has(hit, v.member) {
                backing.push(*v);
            }
        }
    }

    // 20% to those who backed a winner, 80% to the winners. All of it to the
    // winners when nobody backed one.
    let for_vouchers = if backing.is_empty() { 0 } else { pool * 20 / 100 };
    let winner_shares = split(pool - for_vouchers, &vec![1; winners.len()]);
    for (winner, share) in winners.iter().zip(winner_shares) {
        claimable[*winner as usize] += pledge + share;
    }
    let weights: Vec<u64> = backing.iter().map(|v| v.amount).collect();
    for (v, share) in backing.iter().zip(split(for_vouchers, &weights)) {
        claimable[v.voucher as usize] += share;
    }
    Outcome { claimable, pool }
}
