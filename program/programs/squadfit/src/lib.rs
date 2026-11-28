//! SquadFit: a daily race with a weekly prize.
//!
//! Every user has the same five-exercise milestone on each of six days. A trusted
//! "oracle" (a SquadFit server key) tells the program that a player has finished;
//! the PROGRAM decides their position and points, so the app cannot reorder anyone.
//! On the seventh day anyone can settle the week, and the top scorers claim the prize.
//!
//! What you have to trust: the oracle, that the exercises were really done.
//! What you do not have to trust: finish order, points, the winner, or the payout.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W");

/// Days with a milestone (Sunday to Friday). Day index 6 is the rest day.
pub const MILESTONE_DAYS: i64 = 6;

/// Most players who can ever be tied for the top score. Each day hands out
/// 5+4+3+2+1 = 15 points, so a week has at most 90. Once anyone has finished,
/// the top score is at least 5, so at most 90 / 5 = 18 players can share it.
pub const MAX_WINNERS: usize = 18;

#[program]
pub mod squadfit {
    use super::*;

    /// Admin opens a week and locks the prize in a vault only the program can spend.
    /// `day_seconds` is 86400 for real weeks and small for a stage demo.
    pub fn start_week(
        ctx: Context<StartWeek>,
        week_number: u32,
        oracle: Pubkey,
        start_ts: i64,
        day_seconds: i64,
        prize_amount: u64,
    ) -> Result<()> {
        require!(day_seconds >= 60, SquadFitError::DayTooShort);
        require!(prize_amount > 0, SquadFitError::NoPrize);

        let week = &mut ctx.accounts.week;
        week.admin = ctx.accounts.admin.key();
        week.oracle = oracle;
        week.mint = ctx.accounts.mint.key();
        week.week_number = week_number;
        week.start_ts = start_ts;
        week.day_seconds = day_seconds;
        week.prize_amount = prize_amount;
        week.top_score = 0;
        week.winners = Vec::new();
        week.claimed = 0;
        week.settled = false;
        week.bump = ctx.bumps.week;

        // Move the prize from the admin's token account into the vault.
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.admin_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.admin.to_account_info(),
                },
            ),
            prize_amount,
            ctx.accounts.mint.decimals,
        )
    }

    /// Oracle only. Records that `player` finished all of today's exercises.
    /// The finish position comes from a counter held on-chain: 1st gets 5 points,
    /// then 4, 3, 2, 1, and everyone after that 0.
    pub fn complete_milestone(ctx: Context<CompleteMilestone>, day: u8) -> Result<()> {
        let week = &mut ctx.accounts.week;
        require!(!week.settled, SquadFitError::WeekSettled);

        // Only the day that is happening right now can be completed.
        let now = Clock::get()?.unix_timestamp;
        require!(now >= week.start_ts, SquadFitError::WeekNotStarted);
        let today = (now - week.start_ts) / week.day_seconds;
        require!(today < MILESTONE_DAYS, SquadFitError::RestDay);
        require!(i64::from(day) == today, SquadFitError::WrongDay);

        let player = ctx.accounts.player.key();
        let score = &mut ctx.accounts.score;
        if score.wallet == Pubkey::default() {
            score.week = week.key();
            score.wallet = player;
            score.bump = ctx.bumps.score;
        }
        // One completion per player per day: no second try for a better position.
        let day_bit = 1u8 << day;
        require!(score.done & day_bit == 0, SquadFitError::AlreadyCompleted);

        let milestone = &mut ctx.accounts.milestone;
        milestone.week = week.key();
        milestone.day = day;
        milestone.bump = ctx.bumps.milestone;
        milestone.finish_count += 1;
        let rank = milestone.finish_count;
        let points = if rank <= 5 { (6 - rank) as u8 } else { 0 };
        if rank <= 5 {
            milestone.first_five[(rank - 1) as usize] = player;
        }

        score.done |= day_bit;
        score.day_points[day as usize] = points;
        score.total += points;

        // Keep the list of leaders up to date. Scores only ever go up, so a new
        // higher score replaces the list and an equal score joins it.
        if points > 0 {
            if score.total > week.top_score {
                week.top_score = score.total;
                week.winners = vec![player];
            } else if score.total == week.top_score {
                require!(week.winners.len() < MAX_WINNERS, SquadFitError::TooManyWinners);
                week.winners.push(player);
            }
        }

        emit!(MilestoneCompleted { week: week.key(), player, day, rank, points });
        Ok(())
    }

    /// Anyone may call this once the rest day has begun. It freezes the winners.
    pub fn settle_week(ctx: Context<SettleWeek>) -> Result<()> {
        let week = &mut ctx.accounts.week;
        require!(!week.settled, SquadFitError::WeekSettled);
        let rest_starts = week.start_ts + MILESTONE_DAYS * week.day_seconds;
        require!(Clock::get()?.unix_timestamp >= rest_starts, SquadFitError::BeforeRestDay);
        week.settled = true;
        emit!(WeekSettled {
            week: week.key(),
            top_score: week.top_score,
            winners: week.winners.clone(),
        });
        Ok(())
    }

    /// A winner takes their share. A tie splits the prize equally, and any
    /// indivisible remainder goes to the first name on the list.
    pub fn claim_prize(ctx: Context<ClaimPrize>) -> Result<()> {
        let week = &mut ctx.accounts.week;
        require!(week.settled, SquadFitError::NotSettled);

        let winner = ctx.accounts.winner.key();
        let index = week
            .winners
            .iter()
            .position(|w| *w == winner)
            .ok_or(SquadFitError::NotAWinner)?;
        let bit = 1u32 << index;
        require!(week.claimed & bit == 0, SquadFitError::AlreadyClaimed);
        week.claimed |= bit;

        let count = week.winners.len() as u64;
        let mut amount = week.prize_amount / count;
        if index == 0 {
            amount += week.prize_amount % count;
        }
        pay_from_vault(
            week,
            &ctx.accounts.vault,
            &ctx.accounts.winner_token,
            &ctx.accounts.mint,
            &ctx.accounts.token_program,
            amount,
        )
    }

    /// If nobody scored, the admin gets the prize back.
    pub fn reclaim_prize(ctx: Context<ReclaimPrize>) -> Result<()> {
        let week = &ctx.accounts.week;
        require!(week.settled, SquadFitError::NotSettled);
        require!(week.winners.is_empty(), SquadFitError::PrizeHasWinners);
        pay_from_vault(
            week,
            &ctx.accounts.vault,
            &ctx.accounts.admin_token,
            &ctx.accounts.mint,
            &ctx.accounts.token_program,
            ctx.accounts.vault.amount,
        )
    }
}

/// Transfer out of the prize vault. The week account (a PDA) signs for it, which
/// only this program can do.
fn pay_from_vault<'info>(
    week: &Account<'info, SeasonWeek>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    to: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    let number = week.week_number.to_le_bytes();
    let seeds: &[&[u8]] = &[b"week", week.admin.as_ref(), &number, &[week.bump]];
    transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: week.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
        amount,
        mint.decimals,
    )
}

// ------------------------------------------------------------------ accounts

#[account]
#[derive(InitSpace)]
pub struct SeasonWeek {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub mint: Pubkey,
    pub week_number: u32,
    pub start_ts: i64,
    pub day_seconds: i64,
    pub prize_amount: u64,
    pub top_score: u8,
    #[max_len(MAX_WINNERS)]
    pub winners: Vec<Pubkey>,
    /// Bit i is set once winners[i] has claimed.
    pub claimed: u32,
    pub settled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct DayMilestone {
    pub week: Pubkey,
    pub day: u8,
    pub finish_count: u32,
    pub first_five: [Pubkey; 5],
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct PlayerWeekScore {
    pub week: Pubkey,
    pub wallet: Pubkey,
    pub day_points: [u8; 6],
    /// Bit d is set once day d has been completed.
    pub done: u8,
    pub total: u8,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(week_number: u32)]
pub struct StartWeek<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + SeasonWeek::INIT_SPACE,
        seeds = [b"week", admin.key().as_ref(), &week_number.to_le_bytes()],
        bump
    )]
    pub week: Account<'info, SeasonWeek>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = admin,
        seeds = [b"prize", week.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = week,
        token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = admin, token::token_program = token_program)]
    pub admin_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(day: u8)]
pub struct CompleteMilestone<'info> {
    /// Signs and pays the rent for new score accounts.
    #[account(mut)]
    pub oracle: Signer<'info>,
    #[account(mut, has_one = oracle @ SquadFitError::NotTheOracle)]
    pub week: Account<'info, SeasonWeek>,
    /// CHECK: only the address is used, as the identity being scored.
    pub player: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = oracle,
        space = 8 + DayMilestone::INIT_SPACE,
        seeds = [b"day", week.key().as_ref(), &[day]],
        bump
    )]
    pub milestone: Account<'info, DayMilestone>,
    #[account(
        init_if_needed,
        payer = oracle,
        space = 8 + PlayerWeekScore::INIT_SPACE,
        seeds = [b"score", week.key().as_ref(), player.key().as_ref()],
        bump
    )]
    pub score: Account<'info, PlayerWeekScore>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleWeek<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub week: Account<'info, SeasonWeek>,
}

#[derive(Accounts)]
pub struct ClaimPrize<'info> {
    pub winner: Signer<'info>,
    #[account(mut, has_one = mint)]
    pub week: Account<'info, SeasonWeek>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"prize", week.key().as_ref()], bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = winner, token::token_program = token_program)]
    pub winner_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct ReclaimPrize<'info> {
    pub admin: Signer<'info>,
    #[account(has_one = admin, has_one = mint)]
    pub week: Account<'info, SeasonWeek>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"prize", week.key().as_ref()], bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = admin, token::token_program = token_program)]
    pub admin_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

// ------------------------------------------------------------------ events, errors

#[event]
pub struct MilestoneCompleted {
    pub week: Pubkey,
    pub player: Pubkey,
    pub day: u8,
    pub rank: u32,
    pub points: u8,
}

#[event]
pub struct WeekSettled {
    pub week: Pubkey,
    pub top_score: u8,
    pub winners: Vec<Pubkey>,
}

#[error_code]
pub enum SquadFitError {
    #[msg("A day must last at least 60 seconds")]
    DayTooShort,
    #[msg("The prize must be more than zero")]
    NoPrize,
    #[msg("Only the oracle can record a completion")]
    NotTheOracle,
    #[msg("The week has not started")]
    WeekNotStarted,
    #[msg("Today is the rest day")]
    RestDay,
    #[msg("Only today's milestone can be completed")]
    WrongDay,
    #[msg("This player already completed today's milestone")]
    AlreadyCompleted,
    #[msg("Too many players tied")]
    TooManyWinners,
    #[msg("The week is already settled")]
    WeekSettled,
    #[msg("The week can only be settled on the rest day")]
    BeforeRestDay,
    #[msg("The week has not been settled")]
    NotSettled,
    #[msg("This wallet did not win")]
    NotAWinner,
    #[msg("This prize was already claimed")]
    AlreadyClaimed,
    #[msg("The prize belongs to the winners")]
    PrizeHasWinners,
}
