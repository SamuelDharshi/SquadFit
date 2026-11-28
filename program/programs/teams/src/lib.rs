//! SquadFit team challenge.
//!
//! Weekly: each member deposits 2 USDC before the week starts. A team with at
//! least five deposits races: every day the first five of the team to finish
//! score 5,4,3,2,1. Finishing all six days adds 2. Last week's lowest scorer
//! gets 1 extra point on their first finish. After six days the top scorer takes
//! the pot plus a 20 USDC bonus, and the team with the highest average per
//! depositing member wins 50 USDC for each of those members.
//!
//! Weeks roll on: once a week reaches its rest day anyone can open the next one.
//! Four weeks make a season. The team with the most weekly wins (then the best
//! average) is champion and each of its members claims 100 USDC.
//!
//! Trusted: the oracle, that exercises were done; the admin, who adds members.
//! Enforced here: deposits, finish order, points, winners and every payout.
//! Winners are tracked as teams settle, so nobody can name a false one.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("4eDLALDSrwJj5eCykTbVjJptadBP6jEkcKhksehzUYVo");

pub const MIN_MEMBERS: u8 = 5;
pub const MAX_MEMBERS: usize = 8;
pub const MAX_TOP_TEAMS: usize = 16;
pub const MAX_SEASON_TEAMS: usize = 32;
pub const MAX_CHAMPIONS: usize = 8;
pub const NAME_LEN: usize = 32;
pub const DAYS: i64 = 6;
pub const WEEKS_PER_SEASON: u32 = 4;
pub const USDC: u64 = 1_000_000;
pub const STAKE: u64 = 2 * USDC;
pub const BONUS: u64 = 20 * USDC;
pub const GRAND_PER_MEMBER: u64 = 50 * USDC;
pub const SEASON_PER_MEMBER: u64 = 100 * USDC;
pub const STREAK_POINTS: u8 = 2;
pub const COMEBACK_POINTS: u8 = 1;
/// After this, the global week can close even if a team never settled.
pub const GRACE_SECONDS: i64 = 86_400;

#[program]
pub mod teams {
    use super::*;

    /// Once: records the oracle and opens the treasury that pays prizes.
    pub fn initialize(ctx: Context<Initialize>, oracle: Pubkey) -> Result<()> {
        require!(ctx.accounts.mint.decimals == 6, TeamError::WrongMint);
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.oracle = oracle;
        config.mint = ctx.accounts.mint.key();
        config.bump = ctx.bumps.config;
        Ok(())
    }

    /// Admin opens week 1 of a new run. Deposits close at `start_ts`.
    pub fn start_first_week(
        ctx: Context<StartFirstWeek>,
        number: u32,
        start_ts: i64,
        day_seconds: i64,
    ) -> Result<()> {
        require!(day_seconds >= 60, TeamError::DayTooShort);
        let week = &mut ctx.accounts.week;
        week.number = number;
        week.week_no = 1;
        week.first_week = number;
        week.start_ts = start_ts;
        week.day_seconds = day_seconds;
        week.bump = ctx.bumps.week;
        Ok(())
    }

    /// Anyone, once the previous week's rest day begins. The next week starts
    /// seven days after the previous one, skipping any weeks already gone by.
    pub fn start_week(ctx: Context<StartWeek>) -> Result<()> {
        let previous = &ctx.accounts.previous;
        let now = Clock::get()?.unix_timestamp;
        require!(now >= rest_starts(previous), TeamError::BeforeRestDay);
        let length = 7 * previous.day_seconds;
        let mut start = previous.start_ts + length;
        if start <= now {
            start += ((now - start) / length + 1) * length;
        }
        let week = &mut ctx.accounts.week;
        week.number = previous.number + 1;
        week.week_no = previous.week_no + 1;
        week.first_week = if previous.week_no % WEEKS_PER_SEASON == 0 {
            week.number
        } else {
            previous.first_week
        };
        week.start_ts = start;
        week.day_seconds = previous.day_seconds;
        week.bump = ctx.bumps.week;
        Ok(())
    }

    /// The name is part of the address, so no two teams can share one.
    pub fn create_team(ctx: Context<CreateTeam>, name: [u8; NAME_LEN]) -> Result<()> {
        require!(name[0] != 0, TeamError::EmptyName);
        let team = &mut ctx.accounts.team;
        team.name = name;
        team.members = Vec::new();
        team.bump = ctx.bumps.team;
        Ok(())
    }

    /// The member signs; the admin co-signs, so strangers cannot take places.
    pub fn join_team(ctx: Context<ChangeTeam>) -> Result<()> {
        let member = ctx.accounts.member.key();
        let team = &mut ctx.accounts.team;
        require_between_weeks(team)?;
        require!(!team.members.contains(&member), TeamError::AlreadyMember);
        require!(team.members.len() < MAX_MEMBERS, TeamError::TeamFull);
        team.members.push(member);
        Ok(())
    }

    /// Admin only: frees the place of someone who left. Their deposits and
    /// prizes live in each week's roster, so removing them takes nothing away.
    pub fn leave_team(ctx: Context<RemoveMember>) -> Result<()> {
        let member = ctx.accounts.member.key();
        let team = &mut ctx.accounts.team;
        require_between_weeks(team)?;
        let before = team.members.len();
        team.members.retain(|m| *m != member);
        require!(team.members.len() < before, TeamError::NotAMember);
        Ok(())
    }

    /// 2 USDC into this team's vault for the coming week.
    pub fn deposit_stake(ctx: Context<DepositStake>) -> Result<()> {
        let week = &ctx.accounts.week;
        require!(Clock::get()?.unix_timestamp < week.start_ts, TeamError::DepositsClosed);
        let member = ctx.accounts.member.key();
        require!(ctx.accounts.team.members.contains(&member), TeamError::NotAMember);

        let season = &mut ctx.accounts.season;
        if season.first_week == 0 {
            season.first_week = week.first_week;
            season.bump = ctx.bumps.season;
        }

        let team_key = ctx.accounts.team.key();
        let team_week = &mut ctx.accounts.team_week;
        if team_week.team == Pubkey::default() {
            team_week.team = team_key;
            team_week.week = week.number;
            team_week.bump = ctx.bumps.team_week;
            ctx.accounts.week.teams_entered += 1;
        }
        let count = team_week.count as usize;
        require!(!team_week.roster[..count].contains(&member), TeamError::AlreadyDeposited);
        require!(count < MAX_MEMBERS, TeamError::TeamFull);
        team_week.roster[count] = member;
        team_week.count += 1;
        team_week.pot += STAKE;

        // No joining or leaving while the week is being raced.
        let (from, until) = (ctx.accounts.week.start_ts, rest_starts(&ctx.accounts.week));
        let team = &mut ctx.accounts.team;
        team.locked_from = from;
        team.locked_until = until;

        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.member_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.week_vault.to_account_info(),
                    authority: ctx.accounts.member.to_account_info(),
                },
            ),
            STAKE,
            ctx.accounts.mint.decimals,
        )
    }

    /// Oracle only. The program decides the position within the team.
    pub fn complete_milestone(ctx: Context<CompleteMilestone>, day: u8) -> Result<()> {
        let week = &ctx.accounts.week;
        let now = Clock::get()?.unix_timestamp;
        require!(now >= week.start_ts, TeamError::WeekNotStarted);
        let today = (now - week.start_ts) / week.day_seconds;
        require!(today < DAYS, TeamError::RestDay);
        require!(i64::from(day) == today, TeamError::WrongDay);

        let member = ctx.accounts.member.key();
        let team_week_key = ctx.accounts.team_week.key();
        let team_week = &mut ctx.accounts.team_week;
        require!(!team_week.settled, TeamError::AlreadySettled);
        require!(team_week.count >= MIN_MEMBERS, TeamError::TeamTooSmall);
        let index = roster_index(team_week, &member)?;
        let bit = 1u8 << day;
        require!(team_week.done[index] & bit == 0, TeamError::AlreadyFinished);

        let first_finish = team_week.done[index] == 0;
        team_week.done[index] |= bit;
        team_week.finishers[day as usize] += 1;
        let rank = team_week.finishers[day as usize];
        let points = if rank <= 5 { 6 - rank } else { 0 };
        team_week.day_points[index][day as usize] = points;

        let mut bonus = 0;
        if team_week.done[index] == (1 << DAYS) - 1 {
            bonus += STREAK_POINTS;
        }
        if first_finish {
            if let Some(previous) = &ctx.accounts.previous {
                require!(
                    previous.team == team_week.team && previous.week + 1 == week.number,
                    TeamError::WrongPreviousWeek
                );
                if came_last(previous, &member) {
                    bonus += COMEBACK_POINTS;
                }
            }
        }
        team_week.totals[index] += points + bonus;
        emit!(MilestoneFinished { team_week: team_week_key, member, day, rank, points, bonus });
        Ok(())
    }

    /// Anyone, once the rest day begins. Records who may claim what, moves the
    /// 20 USDC bonus in and enters the team on the global and season boards.
    pub fn settle_team_week(ctx: Context<SettleTeamWeek>) -> Result<()> {
        let week = &ctx.accounts.week;
        require!(Clock::get()?.unix_timestamp >= rest_starts(week), TeamError::BeforeRestDay);
        require!(!week.global_settled, TeamError::AlreadySettled);

        let team_week = &mut ctx.accounts.team_week;
        require!(!team_week.settled, TeamError::AlreadySettled);
        let count = team_week.count as usize;
        let racing = team_week.count >= MIN_MEMBERS;
        let top = team_week.totals[..count].iter().copied().max().unwrap_or(0);
        let total: u32 = team_week.totals[..count].iter().map(|t| u32::from(*t)).sum();

        let mut claimable = [0u64; MAX_MEMBERS];
        let mut winners = 0u8;
        if !racing || top == 0 {
            // Sat out, or nobody finished anything: deposits go back, no bonus.
            claimable[..count].fill(STAKE);
        } else {
            let best: Vec<usize> = (0..count).filter(|i| team_week.totals[*i] == top).collect();
            let prize = team_week.pot + BONUS;
            let share = prize / best.len() as u64;
            for (n, i) in best.iter().enumerate() {
                claimable[*i] = share + if n == 0 { prize % best.len() as u64 } else { 0 };
                winners |= 1 << *i;
            }
        }
        team_week.claimable = claimable;
        team_week.winners = winners;
        team_week.settled = true;
        let team = team_week.team;

        let week = &mut ctx.accounts.week;
        week.teams_settled += 1;
        if racing && total > 0 {
            // Averages are compared as fractions: no rounding, and no advantage
            // for a bigger team.
            let ours = u64::from(total) * week.best_count.max(1);
            let best = week.best_total * count as u64;
            if week.top_teams.is_empty() || ours > best {
                week.best_total = u64::from(total);
                week.best_count = count as u64;
                week.top_teams = vec![team];
            } else if ours == best {
                require!(week.top_teams.len() < MAX_TOP_TEAMS, TeamError::TooManyTies);
                week.top_teams.push(team);
            }

            let season = &mut ctx.accounts.season;
            let entry = match season.entries.iter().position(|e| e.team == team) {
                Some(i) => Some(i),
                None if season.entries.len() < MAX_SEASON_TEAMS => {
                    season.entries.push(Standing { team, wins: 0, points: 0, member_weeks: 0 });
                    Some(season.entries.len() - 1)
                }
                None => None,
            };
            if let Some(i) = entry {
                season.entries[i].points += total;
                season.entries[i].member_weeks += count as u32;
            }
        }

        if racing && top > 0 {
            let seeds: &[&[u8]] = &[b"config", &[ctx.accounts.config.bump]];
            transfer_checked(
                CpiContext::new(
                    ctx.accounts.token_program.key(),
                    TransferChecked {
                        from: ctx.accounts.treasury.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.week_vault.to_account_info(),
                        authority: ctx.accounts.config.to_account_info(),
                    },
                )
                .with_signer(&[seeds]),
                BONUS,
                ctx.accounts.mint.decimals,
            )?;
        }
        Ok(())
    }

    /// Anyone, after every entered team has settled (or a day later).
    pub fn settle_global_week(ctx: Context<SettleGlobalWeek>) -> Result<()> {
        let week = &mut ctx.accounts.week;
        let now = Clock::get()?.unix_timestamp;
        require!(now >= rest_starts(week), TeamError::BeforeRestDay);
        require!(!week.global_settled, TeamError::AlreadySettled);
        require!(
            week.teams_settled >= week.teams_entered || now >= rest_starts(week) + GRACE_SECONDS,
            TeamError::TeamsPending
        );
        week.global_settled = true;

        let season = &mut ctx.accounts.season;
        if season.first_week == 0 {
            season.first_week = week.first_week;
            season.bump = ctx.bumps.season;
        }
        for entry in season.entries.iter_mut() {
            if week.top_teams.contains(&entry.team) {
                entry.wins += 1;
            }
        }
        season.weeks_settled += 1;
        emit!(GlobalSettled { week: week.number, teams: week.top_teams.clone() });
        Ok(())
    }

    /// Anyone, after the season's four weeks are settled.
    pub fn settle_season(ctx: Context<SettleSeason>) -> Result<()> {
        let season = &mut ctx.accounts.season;
        require!(!season.settled, TeamError::AlreadySettled);
        require!(u32::from(season.weeks_settled) >= WEEKS_PER_SEASON, TeamError::SeasonNotOver);

        // Most weekly wins, then the best average.
        let rank = |a: &Standing, b: &Standing| {
            a.wins.cmp(&b.wins).then_with(|| {
                (u64::from(a.points) * u64::from(b.member_weeks))
                    .cmp(&(u64::from(b.points) * u64::from(a.member_weeks)))
            })
        };
        let champions: Vec<Pubkey> = match season.entries.iter().copied().max_by(rank) {
            Some(best) => season
                .entries
                .iter()
                .filter(|e| rank(e, &best).is_eq())
                .map(|e| e.team)
                .take(MAX_CHAMPIONS)
                .collect(),
            None => Vec::new(),
        };
        season.champions = champions.clone();
        season.settled = true;
        emit!(SeasonSettled { first_week: season.first_week, champions });
        Ok(())
    }

    /// The team winner's share of pot and bonus, or a refund. Never expires.
    pub fn claim_team(ctx: Context<ClaimTeam>) -> Result<()> {
        let team_week = &mut ctx.accounts.team_week;
        let index = roster_index(team_week, &ctx.accounts.member.key())?;
        require!(team_week.settled, TeamError::NotSettled);
        let amount = team_week.claimable[index];
        require!(amount > 0, TeamError::NothingToClaim);
        team_week.claimable[index] = 0;

        let team = team_week.team;
        let number = team_week.week.to_le_bytes();
        let seeds: &[&[u8]] = &[b"team_week", team.as_ref(), &number, &[team_week.bump]];
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.week_vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.member_token.to_account_info(),
                    authority: team_week.to_account_info(),
                },
            )
            .with_signer(&[seeds]),
            amount,
            ctx.accounts.mint.decimals,
        )
    }

    /// 50 USDC for each depositing member of the top team, split between ties.
    pub fn claim_grand(ctx: Context<ClaimGrand>) -> Result<()> {
        let week = &ctx.accounts.week;
        require!(week.global_settled, TeamError::NotSettled);
        let team_week = &mut ctx.accounts.team_week;
        require!(week.top_teams.contains(&team_week.team), TeamError::NotTopTeam);
        let bit = 1u8 << roster_index(team_week, &ctx.accounts.member.key())?;
        require!(team_week.grand_claimed & bit == 0, TeamError::NothingToClaim);
        team_week.grand_claimed |= bit;
        let amount = GRAND_PER_MEMBER / week.top_teams.len() as u64;
        pay_from_treasury(
            &ctx.accounts.config,
            &ctx.accounts.mint,
            &ctx.accounts.treasury,
            &ctx.accounts.member_token,
            &ctx.accounts.token_program,
            amount,
        )
    }

    /// 100 USDC for each champion member who deposited in the season's last week.
    pub fn claim_season(ctx: Context<ClaimSeason>) -> Result<()> {
        let season = &ctx.accounts.season;
        require!(season.settled, TeamError::NotSettled);
        let team_week = &mut ctx.accounts.team_week;
        require!(season.champions.contains(&team_week.team), TeamError::NotTopTeam);
        require!(
            team_week.week == season.first_week + WEEKS_PER_SEASON - 1,
            TeamError::NotTheFinalWeek
        );
        let bit = 1u8 << roster_index(team_week, &ctx.accounts.member.key())?;
        require!(team_week.season_claimed & bit == 0, TeamError::NothingToClaim);
        team_week.season_claimed |= bit;
        let amount = SEASON_PER_MEMBER / season.champions.len() as u64;
        pay_from_treasury(
            &ctx.accounts.config,
            &ctx.accounts.mint,
            &ctx.accounts.treasury,
            &ctx.accounts.member_token,
            &ctx.accounts.token_program,
            amount,
        )
    }
}

fn pay_from_treasury<'info>(
    config: &Account<'info, Config>,
    mint: &InterfaceAccount<'info, Mint>,
    treasury: &InterfaceAccount<'info, TokenAccount>,
    to: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[u8]] = &[b"config", &[config.bump]];
    transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: treasury.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: config.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
        amount,
        mint.decimals,
    )
}

fn rest_starts(week: &Week) -> i64 {
    week.start_ts + DAYS * week.day_seconds
}

fn require_between_weeks(team: &Team) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(now < team.locked_from || now >= team.locked_until, TeamError::MidWeek);
    Ok(())
}

fn roster_index(team_week: &TeamWeek, wallet: &Pubkey) -> Result<usize> {
    team_week.roster[..team_week.count as usize]
        .iter()
        .position(|m| m == wallet)
        .ok_or_else(|| error!(TeamError::NoDeposit))
}

/// True if the wallet had the lowest score, and not everyone was level.
fn came_last(previous: &TeamWeek, wallet: &Pubkey) -> bool {
    let totals = &previous.totals[..previous.count as usize];
    let (Some(low), Some(high)) = (totals.iter().min(), totals.iter().max()) else {
        return false;
    };
    low < high && roster_index(previous, wallet).is_ok_and(|i| totals[i] == *low)
}

// ------------------------------------------------------------------ state

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub mint: Pubkey,
    pub bump: u8,
}

/// One week, and its global scoreboard.
#[account]
#[derive(InitSpace)]
pub struct Week {
    /// Unique, and consecutive within a run.
    pub number: u32,
    /// 1, 2, 3… within the run.
    pub week_no: u32,
    /// Number of the first week of this week's four-week season.
    pub first_week: u32,
    pub start_ts: i64,
    pub day_seconds: i64,
    pub teams_entered: u16,
    pub teams_settled: u16,
    /// The best average so far is best_total / best_count.
    pub best_total: u64,
    pub best_count: u64,
    /// Teams sharing the best average.
    #[max_len(MAX_TOP_TEAMS)]
    pub top_teams: Vec<Pubkey>,
    pub global_settled: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct Standing {
    pub team: Pubkey,
    pub wins: u8,
    pub points: u32,
    pub member_weeks: u32,
}

/// Four weeks of standings.
#[account]
#[derive(InitSpace)]
pub struct Season {
    pub first_week: u32,
    #[max_len(MAX_SEASON_TEAMS)]
    pub entries: Vec<Standing>,
    pub weeks_settled: u8,
    #[max_len(MAX_CHAMPIONS)]
    pub champions: Vec<Pubkey>,
    pub settled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Team {
    pub name: [u8; NAME_LEN],
    #[max_len(MAX_MEMBERS)]
    pub members: Vec<Pubkey>,
    /// Membership is frozen between these times.
    pub locked_from: i64,
    pub locked_until: i64,
    pub bump: u8,
}

/// A team's week: who deposited, the daily finish counters and their points.
/// Index `i` everywhere is `roster[i]`, so later team changes move nobody.
#[account]
#[derive(InitSpace)]
pub struct TeamWeek {
    pub team: Pubkey,
    pub week: u32,
    pub count: u8,
    pub roster: [Pubkey; MAX_MEMBERS],
    pub pot: u64,
    pub finishers: [u8; 6],
    pub done: [u8; MAX_MEMBERS],
    pub day_points: [[u8; 6]; MAX_MEMBERS],
    pub totals: [u8; MAX_MEMBERS],
    pub winners: u8,
    pub claimable: [u64; MAX_MEMBERS],
    pub grand_claimed: u8,
    pub season_claimed: u8,
    pub settled: bool,
    pub bump: u8,
}

// ------------------------------------------------------------------ accounts

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = admin,
        seeds = [b"treasury"],
        bump,
        token::mint = mint,
        token::authority = config,
        token::token_program = token_program
    )]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(number: u32)]
pub struct StartFirstWeek<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        space = 8 + Week::INIT_SPACE,
        seeds = [b"week".as_ref(), &number.to_le_bytes()],
        bump
    )]
    pub week: Box<Account<'info, Week>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct StartWeek<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    pub previous: Box<Account<'info, Week>>,
    #[account(
        init,
        payer = caller,
        space = 8 + Week::INIT_SPACE,
        seeds = [b"week".as_ref(), &(previous.number + 1).to_le_bytes()],
        bump
    )]
    pub week: Box<Account<'info, Week>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(name: [u8; 32])]
pub struct CreateTeam<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + Team::INIT_SPACE, seeds = [b"team".as_ref(), &name], bump)]
    pub team: Box<Account<'info, Team>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ChangeTeam<'info> {
    pub member: Signer<'info>,
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub team: Box<Account<'info, Team>>,
}

#[derive(Accounts)]
pub struct RemoveMember<'info> {
    /// CHECK: only the address is used.
    pub member: UncheckedAccount<'info>,
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub team: Box<Account<'info, Team>>,
}

#[derive(Accounts)]
pub struct DepositStake<'info> {
    pub member: Signer<'info>,
    /// Pays rent, so members need no SOL.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub week: Box<Account<'info, Week>>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Season::INIT_SPACE,
        seeds = [b"season".as_ref(), &week.first_week.to_le_bytes()],
        bump
    )]
    pub season: Box<Account<'info, Season>>,
    #[account(mut)]
    pub team: Box<Account<'info, Team>>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + TeamWeek::INIT_SPACE,
        seeds = [b"team_week", team.key().as_ref(), &week.number.to_le_bytes()],
        bump
    )]
    pub team_week: Box<Account<'info, TeamWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init_if_needed,
        payer = payer,
        seeds = [b"week_vault", team_week.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = team_week,
        token::token_program = token_program
    )]
    pub week_vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CompleteMilestone<'info> {
    pub oracle: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = oracle @ TeamError::NotTheOracle)]
    pub config: Account<'info, Config>,
    pub week: Box<Account<'info, Week>>,
    /// CHECK: only the address is used, to find the member's place in the roster.
    pub member: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [b"team_week", team_week.team.as_ref(), &week.number.to_le_bytes()],
        bump = team_week.bump
    )]
    pub team_week: Box<Account<'info, TeamWeek>>,
    /// The same team's week before, if it raced, for the comeback point.
    pub previous: Option<Box<Account<'info, TeamWeek>>>,
}

#[derive(Accounts)]
pub struct SettleTeamWeek<'info> {
    pub caller: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub week: Box<Account<'info, Week>>,
    #[account(mut, seeds = [b"season".as_ref(), &week.first_week.to_le_bytes()], bump = season.bump)]
    pub season: Box<Account<'info, Season>>,
    #[account(
        mut,
        seeds = [b"team_week", team_week.team.as_ref(), &week.number.to_le_bytes()],
        bump = team_week.bump
    )]
    pub team_week: Box<Account<'info, TeamWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"treasury"], bump)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, seeds = [b"week_vault", team_week.key().as_ref()], bump)]
    pub week_vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct SettleGlobalWeek<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    #[account(mut)]
    pub week: Box<Account<'info, Week>>,
    #[account(
        init_if_needed,
        payer = caller,
        space = 8 + Season::INIT_SPACE,
        seeds = [b"season".as_ref(), &week.first_week.to_le_bytes()],
        bump
    )]
    pub season: Box<Account<'info, Season>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleSeason<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub season: Box<Account<'info, Season>>,
}

#[derive(Accounts)]
pub struct ClaimTeam<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub team_week: Box<Account<'info, TeamWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"week_vault", team_week.key().as_ref()], bump)]
    pub week_vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct ClaimGrand<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Box<Account<'info, Config>>,
    pub week: Box<Account<'info, Week>>,
    #[account(mut, constraint = team_week.week == week.number)]
    pub team_week: Box<Account<'info, TeamWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"treasury"], bump)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct ClaimSeason<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Box<Account<'info, Config>>,
    pub season: Box<Account<'info, Season>>,
    #[account(mut)]
    pub team_week: Box<Account<'info, TeamWeek>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, seeds = [b"treasury"], bump)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member, token::token_program = token_program)]
    pub member_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

// ------------------------------------------------------------------ events, errors

#[event]
pub struct MilestoneFinished {
    pub team_week: Pubkey,
    pub member: Pubkey,
    pub day: u8,
    pub rank: u8,
    pub points: u8,
    pub bonus: u8,
}

#[event]
pub struct GlobalSettled {
    pub week: u32,
    pub teams: Vec<Pubkey>,
}

#[event]
pub struct SeasonSettled {
    pub first_week: u32,
    pub champions: Vec<Pubkey>,
}

#[error_code]
pub enum TeamError {
    #[msg("Wrong mint")]
    WrongMint,
    #[msg("A day must last at least 60 seconds")]
    DayTooShort,
    #[msg("A team needs a name")]
    EmptyName,
    #[msg("Already a member")]
    AlreadyMember,
    #[msg("A team has at most 8 members")]
    TeamFull,
    #[msg("A team needs at least 5 deposits to race")]
    TeamTooSmall,
    #[msg("Not a member of this team")]
    NotAMember,
    #[msg("Teams only change between weeks")]
    MidWeek,
    #[msg("Deposits closed when the week started")]
    DepositsClosed,
    #[msg("Already deposited this week")]
    AlreadyDeposited,
    #[msg("Only members who deposited can score")]
    NoDeposit,
    #[msg("Only the oracle can record a finish")]
    NotTheOracle,
    #[msg("The week has not started")]
    WeekNotStarted,
    #[msg("Today is the rest day")]
    RestDay,
    #[msg("Only today's milestone can be finished")]
    WrongDay,
    #[msg("Already finished today")]
    AlreadyFinished,
    #[msg("That is not this team's previous week")]
    WrongPreviousWeek,
    #[msg("This can only be done on the rest day")]
    BeforeRestDay,
    #[msg("Already settled")]
    AlreadySettled,
    #[msg("Some teams have not settled yet")]
    TeamsPending,
    #[msg("Too many teams tied")]
    TooManyTies,
    #[msg("Not settled yet")]
    NotSettled,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Not on a winning team")]
    NotTopTeam,
    #[msg("The season's four weeks are not all settled")]
    SeasonNotOver,
    #[msg("Claim with your deposit from the season's last week")]
    NotTheFinalWeek,
}
