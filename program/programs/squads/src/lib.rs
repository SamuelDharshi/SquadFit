//! SquadFit squads: friends lock a pledge on a weekly goal, vouch for each other,
//! and the program redistributes what was missed.
//!
//! Trusted: the oracle, which reports each member's weekly total, and the squad
//! authority (SquadFit's server), which decides who may join.
//! Enforced here: custody of the money, the vouching rules, the split and who can
//! claim what. If the oracle disappears, everyone is refunded after a grace period.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

pub mod math;

declare_id!("4kWn3Gcgsk64VRpFMazwY6HsFaLzhSRhw3hmu3yxX2U2");

pub const MAX_MEMBERS: usize = 8;
/// Every pair of 8 members, one direction each (reciprocal vouches are refused).
pub const MAX_VOUCHES: usize = 28;
pub const USDC: u64 = 1_000_000;
pub const MIN_PLEDGE: u64 = USDC;
pub const MAX_PLEDGE: u64 = 10 * USDC;
pub const MAX_VOUCH: u64 = 5 * USDC;
/// How long after the deadline an unreported week is refunded instead.
pub const GRACE_SECONDS: i64 = 3 * 86_400;

#[program]
pub mod squads {
    use super::*;

    /// Opens a squad and its vault. `week` and `week_start` let an existing squad
    /// continue where it was.
    #[allow(clippy::too_many_arguments)]
    pub fn create_squad(
        ctx: Context<CreateSquad>,
        id: [u8; 16],
        oracle: Pubkey,
        goal_target: u32,
        pledge_amount: u64,
        week_seconds: i64,
        week: u32,
        week_start: i64,
    ) -> Result<()> {
        require!(goal_target > 0, SquadError::BadGoal);
        require!(
            (MIN_PLEDGE..=MAX_PLEDGE).contains(&pledge_amount),
            SquadError::BadPledge
        );
        require!(week_seconds >= 60, SquadError::WeekTooShort);
        require!(ctx.accounts.mint.decimals == 6, SquadError::WrongMint);

        let squad = &mut ctx.accounts.squad;
        squad.authority = ctx.accounts.authority.key();
        squad.oracle = oracle;
        squad.mint = ctx.accounts.mint.key();
        squad.id = id;
        squad.goal_target = goal_target;
        squad.pledge_amount = pledge_amount;
        squad.week_seconds = week_seconds;
        squad.week = week;
        squad.week_start = week_start;
        squad.members = Vec::new();
        squad.bump = ctx.bumps.squad;
        Ok(())
    }

    /// The member signs; the squad authority co-signs, so strangers cannot take slots.
    pub fn join_squad(ctx: Context<JoinSquad>) -> Result<()> {
        let member = ctx.accounts.member.key();
        let squad = &mut ctx.accounts.squad;
        require!(!squad.members.contains(&member), SquadError::AlreadyMember);
        require!(squad.members.len() < MAX_MEMBERS, SquadError::SquadFull);
        squad.members.push(member);

        let streak = &mut ctx.accounts.streak;
        streak.wallet = member;
        streak.bump = ctx.bumps.streak;
        Ok(())
    }

    /// Locks this week's pledge in the squad vault.
    pub fn pledge(ctx: Context<Pledge>, week: u32) -> Result<()> {
        let squad = &ctx.accounts.squad;
        require_open(squad, week)?;
        let index = member_index(squad, &ctx.accounts.member.key())?;
        let record = &mut ctx.accounts.squad_week;
        init_week(record, squad.key(), week, ctx.bumps.squad_week);
        require!(record.pledged & (1 << index) == 0, SquadError::AlreadyPledged);
        record.pledged |= 1 << index;

        deposit(
            &ctx.accounts.member,
            &ctx.accounts.member_token,
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.token_program,
            squad.pledge_amount,
        )
    }

    /// Puts a stake behind a squad-mate who has pledged.
    pub fn vouch(ctx: Context<VouchFor>, week: u32, member: Pubkey, amount: u64) -> Result<()> {
        let squad = &ctx.accounts.squad;
        require_open(squad, week)?;
        require!(amount > 0 && amount <= MAX_VOUCH, SquadError::BadVouchAmount);
        let voucher = member_index(squad, &ctx.accounts.voucher.key())?;
        let backed = member_index(squad, &member)?;
        require!(voucher != backed, SquadError::SelfVouch);

        let record = &mut ctx.accounts.squad_week;
        require!(record.pledged & (1 << backed) != 0, SquadError::MemberHasNotPledged);
        for v in &record.vouches {
            require!(!(v.voucher == backed && v.member == voucher), SquadError::Reciprocal);
            require!(!(v.voucher == voucher && v.member == backed), SquadError::DuplicateVouch);
        }
        require!(record.vouches.len() < MAX_VOUCHES, SquadError::TooManyVouches);
        record.vouches.push(Vouch { voucher, member: backed, amount });

        deposit(
            &ctx.accounts.voucher,
            &ctx.accounts.voucher_token,
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.token_program,
            amount,
        )
    }

    /// Oracle only, after the deadline: a member's final total for the week.
    pub fn report_progress(
        ctx: Context<ReportProgress>,
        week: u32,
        member: Pubkey,
        progress: u32,
    ) -> Result<()> {
        let squad = &ctx.accounts.squad;
        require!(week == squad.week, SquadError::WrongWeek);
        require!(Clock::get()?.unix_timestamp >= deadline(squad), SquadError::BeforeDeadline);
        let index = member_index(squad, &member)?;
        let record = &mut ctx.accounts.squad_week;
        require!(!record.settled, SquadError::AlreadySettled);
        require!(record.pledged & (1 << index) != 0, SquadError::MemberHasNotPledged);
        record.progress[index as usize] = progress;
        record.reported |= 1 << index;
        Ok(())
    }

    /// Anyone may call this after the deadline. Pass the streak account of every
    /// member who pledged, in member order, as remaining accounts.
    pub fn settle_squad_week<'info>(
        ctx: Context<'info, SettleSquadWeek<'info>>,
        week: u32,
    ) -> Result<()> {
        let squad_key = ctx.accounts.squad.key();
        let squad = &mut ctx.accounts.squad;
        require!(week == squad.week, SquadError::WrongWeek);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= deadline(squad), SquadError::BeforeDeadline);

        let record = &mut ctx.accounts.squad_week;
        init_week(record, squad_key, week, ctx.bumps.squad_week);
        require!(!record.settled, SquadError::AlreadySettled);

        let all_reported = record.reported == record.pledged;
        require!(all_reported || now >= deadline(squad) + GRACE_SECONDS, SquadError::NotAllReported);

        let mut hit = 0u8;
        if all_reported {
            for i in 0..squad.members.len() {
                if record.pledged & (1 << i) != 0 && record.progress[i] >= squad.goal_target {
                    hit |= 1 << i;
                }
            }
        }
        // With a missing report, `hit` stays empty, which refunds everyone.
        let outcome = math::settle(squad.pledge_amount, record.pledged, hit, &record.vouches);
        record.hit = hit;
        record.claimable = outcome.claimable;
        record.pool = outcome.pool;
        record.settled = true;

        if all_reported {
            let mut streaks = ctx.remaining_accounts.iter();
            for (i, wallet) in squad.members.iter().enumerate() {
                if record.pledged & (1 << i) == 0 {
                    continue;
                }
                let info = streaks.next().ok_or(SquadError::MissingStreak)?;
                let expected =
                    Pubkey::find_program_address(&[b"streak", wallet.as_ref()], &crate::ID).0;
                require_keys_eq!(info.key(), expected, SquadError::MissingStreak);
                let mut streak: Account<Streak> = Account::try_from(info)?;
                if hit & (1 << i) != 0 {
                    streak.current += 1;
                    streak.best = streak.best.max(streak.current);
                    streak.completed += 1;
                } else {
                    streak.current = 0;
                }
                streak.exit(&crate::ID)?;
            }
        }

        squad.week += 1;
        squad.week_start = now;
        emit!(SquadSettled { squad: squad_key, week, pool: outcome.pool, hit });
        Ok(())
    }

    /// Takes everything the week owes the caller: their pledge, their share of the
    /// pool and what their vouches returned.
    pub fn claim_squad(ctx: Context<ClaimSquad>, week: u32) -> Result<()> {
        let squad = &ctx.accounts.squad;
        let index = member_index(squad, &ctx.accounts.member.key())? as usize;
        let record = &mut ctx.accounts.squad_week;
        require!(record.week == week && record.settled, SquadError::NotSettled);
        let amount = record.claimable[index];
        require!(amount > 0, SquadError::NothingToClaim);
        record.claimable[index] = 0;

        let seeds: &[&[u8]] = &[b"squad", squad.authority.as_ref(), &squad.id, &[squad.bump]];
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.member_token.to_account_info(),
                    authority: squad.to_account_info(),
                },
            )
            .with_signer(&[seeds]),
            amount,
            ctx.accounts.mint.decimals,
        )
    }
}

// ------------------------------------------------------------------ helpers

fn deadline(squad: &Squad) -> i64 {
    squad.week_start + squad.week_seconds
}

/// Stakes are only accepted for the current week, before its deadline.
fn require_open(squad: &Squad, week: u32) -> Result<()> {
    require!(week == squad.week, SquadError::WrongWeek);
    require!(Clock::get()?.unix_timestamp < deadline(squad), SquadError::AfterDeadline);
    Ok(())
}

fn member_index(squad: &Squad, wallet: &Pubkey) -> Result<u8> {
    squad
        .members
        .iter()
        .position(|m| m == wallet)
        .map(|i| i as u8)
        .ok_or_else(|| error!(SquadError::NotAMember))
}

fn init_week(record: &mut SquadWeek, squad: Pubkey, week: u32, bump: u8) {
    if record.squad == Pubkey::default() {
        record.squad = squad;
        record.week = week;
        record.bump = bump;
    }
}

fn deposit<'info>(
    owner: &Signer<'info>,
    from: &InterfaceAccount<'info, TokenAccount>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: vault.to_account_info(),
                authority: owner.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

// ------------------------------------------------------------------ state

#[account]
#[derive(InitSpace)]
pub struct Squad {
    pub authority: Pubkey,
    pub oracle: Pubkey,
    pub mint: Pubkey,
    pub id: [u8; 16],
    pub goal_target: u32,
    pub pledge_amount: u64,
    pub week_seconds: i64,
    pub week: u32,
    pub week_start: i64,
    #[max_len(MAX_MEMBERS)]
    pub members: Vec<Pubkey>,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct Vouch {
    /// Positions in `Squad::members`.
    pub voucher: u8,
    pub member: u8,
    pub amount: u64,
}

#[account]
#[derive(InitSpace)]
pub struct SquadWeek {
    pub squad: Pubkey,
    pub week: u32,
    /// Bit i refers to member i.
    pub pledged: u8,
    pub reported: u8,
    pub hit: u8,
    pub progress: [u32; MAX_MEMBERS],
    #[max_len(MAX_VOUCHES)]
    pub vouches: Vec<Vouch>,
    pub claimable: [u64; MAX_MEMBERS],
    pub pool: u64,
    pub settled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Streak {
    pub wallet: Pubkey,
    pub current: u32,
    pub best: u32,
    pub completed: u32,
    pub bump: u8,
}

// ------------------------------------------------------------------ accounts

#[derive(Accounts)]
#[instruction(id: [u8; 16])]
pub struct CreateSquad<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Squad::INIT_SPACE,
        seeds = [b"squad", authority.key().as_ref(), &id],
        bump
    )]
    pub squad: Box<Account<'info, Squad>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = authority,
        seeds = [b"vault", squad.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = squad,
        token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinSquad<'info> {
    pub member: Signer<'info>,
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        init_if_needed,
        payer = authority,
        space = 8 + Streak::INIT_SPACE,
        seeds = [b"streak", member.key().as_ref()],
        bump
    )]
    pub streak: Account<'info, Streak>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(week: u32)]
pub struct Pledge<'info> {
    pub member: Signer<'info>,
    /// Pays rent for the week record, so members need no SOL.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(has_one = mint)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + SquadWeek::INIT_SPACE,
        seeds = [b"squad_week", squad.key().as_ref(), &week.to_le_bytes()],
        bump
    )]
    pub squad_week: Box<Account<'info, SquadWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"vault", squad.key().as_ref()], bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(week: u32)]
pub struct VouchFor<'info> {
    pub voucher: Signer<'info>,
    #[account(has_one = mint)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        mut,
        seeds = [b"squad_week", squad.key().as_ref(), &week.to_le_bytes()],
        bump = squad_week.bump
    )]
    pub squad_week: Box<Account<'info, SquadWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"vault", squad.key().as_ref()], bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = voucher, token::token_program = token_program)]
    pub voucher_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(week: u32)]
pub struct ReportProgress<'info> {
    pub oracle: Signer<'info>,
    #[account(has_one = oracle @ SquadError::NotTheOracle)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        mut,
        seeds = [b"squad_week", squad.key().as_ref(), &week.to_le_bytes()],
        bump = squad_week.bump
    )]
    pub squad_week: Box<Account<'info, SquadWeek>>,
}

#[derive(Accounts)]
#[instruction(week: u32)]
pub struct SettleSquadWeek<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    #[account(mut)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        init_if_needed,
        payer = caller,
        space = 8 + SquadWeek::INIT_SPACE,
        seeds = [b"squad_week", squad.key().as_ref(), &week.to_le_bytes()],
        bump
    )]
    pub squad_week: Box<Account<'info, SquadWeek>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(week: u32)]
pub struct ClaimSquad<'info> {
    pub member: Signer<'info>,
    #[account(has_one = mint)]
    pub squad: Box<Account<'info, Squad>>,
    #[account(
        mut,
        seeds = [b"squad_week", squad.key().as_ref(), &week.to_le_bytes()],
        bump = squad_week.bump
    )]
    pub squad_week: Box<Account<'info, SquadWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"vault", squad.key().as_ref()], bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

// ------------------------------------------------------------------ events, errors

#[event]
pub struct SquadSettled {
    pub squad: Pubkey,
    pub week: u32,
    pub pool: u64,
    pub hit: u8,
}

#[error_code]
pub enum SquadError {
    #[msg("The goal must be more than zero")]
    BadGoal,
    #[msg("A pledge is between 1 and 10 USDC")]
    BadPledge,
    #[msg("A week must last at least 60 seconds")]
    WeekTooShort,
    #[msg("The mint must have 6 decimals")]
    WrongMint,
    #[msg("Already a member")]
    AlreadyMember,
    #[msg("A squad has at most 8 members")]
    SquadFull,
    #[msg("Not a member of this squad")]
    NotAMember,
    #[msg("Not the current week")]
    WrongWeek,
    #[msg("The week's deadline has passed")]
    AfterDeadline,
    #[msg("The week is not over yet")]
    BeforeDeadline,
    #[msg("Already pledged this week")]
    AlreadyPledged,
    #[msg("A vouch is more than 0 and at most 5 USDC")]
    BadVouchAmount,
    #[msg("You cannot vouch for yourself")]
    SelfVouch,
    #[msg("That member has not pledged")]
    MemberHasNotPledged,
    #[msg("They already vouched for you this week")]
    Reciprocal,
    #[msg("Already vouched for them this week")]
    DuplicateVouch,
    #[msg("Too many vouches")]
    TooManyVouches,
    #[msg("Only the oracle can report progress")]
    NotTheOracle,
    #[msg("Not every pledged member has a reported total")]
    NotAllReported,
    #[msg("A streak account is missing or wrong")]
    MissingStreak,
    #[msg("The week is already settled")]
    AlreadySettled,
    #[msg("The week has not been settled")]
    NotSettled,
    #[msg("Nothing to claim")]
    NothingToClaim,
}
