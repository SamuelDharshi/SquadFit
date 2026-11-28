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
