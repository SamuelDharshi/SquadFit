//! Runs the built teams program inside LiteSVM.

use anchor_lang::{
    prelude::{Clock, Pubkey},
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use anchor_spl::token::ID as TOKEN_PROGRAM;
use litesvm::LiteSVM;
use solana_account::Account;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;
use teams::{accounts, instruction, Season, TeamWeek, Week, NAME_LEN};

const USDC: u64 = 1_000_000;
const DAY: i64 = 180;
const START: i64 = 1_000_000;

struct Squad {
    team: Pubkey,
    members: Vec<Keypair>,
    tokens: Vec<Pubkey>,
}

struct World {
    svm: LiteSVM,
    admin: Keypair,
    oracle: Keypair,
    mint: Pubkey,
    config: Pubkey,
    treasury: Pubkey,
    /// The week the helpers act on.
    number: u32,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &teams::id()).0
}

fn week_key(number: u32) -> Pubkey {
    pda(&[b"week", &number.to_le_bytes()])
}

fn season_key() -> Pubkey {
    pda(&[b"season", &1u32.to_le_bytes()])
}

fn team_week(s: &Squad, number: u32) -> Pubkey {
    pda(&[b"team_week", s.team.as_ref(), &number.to_le_bytes()])
}

fn vault(s: &Squad, number: u32) -> Pubkey {
    pda(&[b"week_vault", team_week(s, number).as_ref()])
}

fn put(svm: &mut LiteSVM, address: Pubkey, data: Vec<u8>) {
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(address, Account { lamports, data, owner: TOKEN_PROGRAM, executable: false, rent_epoch: 0 })
        .unwrap();
}

fn token_data(mint: Pubkey, owner: Pubkey, amount: u64) -> Vec<u8> {
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint.as_ref());
    data[32..64].copy_from_slice(owner.as_ref());
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data[108] = 1;
    data
}

fn name(label: &str) -> [u8; NAME_LEN] {
    let mut name = [0u8; NAME_LEN];
    name[..label.len()].copy_from_slice(label.as_bytes());
    name
}

impl World {
    fn new() -> World {
        let mut svm = LiteSVM::new();
        svm.add_program(teams::id(), include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/teams.so")))
            .unwrap();
        let admin = Keypair::new();
        let oracle = Keypair::new();
        svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
        svm.airdrop(&oracle.pubkey(), 1_000_000_000).unwrap();
        let mint = Pubkey::new_unique();
        let mut data = vec![0u8; 82];
        data[36..44].copy_from_slice(&(100_000 * USDC).to_le_bytes());
        data[44] = 6;
        data[45] = 1;
        put(&mut svm, mint, data);

        let config = pda(&[b"config"]);
        let treasury = pda(&[b"treasury"]);
        let mut world = World { svm, admin, oracle, mint, config, treasury, number: 1 };
        world.at(-100);

        let admin = world.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::Initialize { oracle: world.oracle.pubkey() }.data(),
            accounts::Initialize {
                admin: admin.pubkey(),
                config,
                mint,
                treasury,
                token_program: TOKEN_PROGRAM,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        world.send(ix, &[&admin]).unwrap();
        // Fund the treasury by writing its balance directly.
        put(&mut world.svm, treasury, token_data(mint, config, 50_000 * USDC));

        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::StartFirstWeek { number: 1, start_ts: START, day_seconds: DAY }.data(),
            accounts::StartFirstWeek {
                admin: admin.pubkey(),
                config,
                week: week_key(1),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        world.send(ix, &[&admin]).unwrap();
        world
    }

    fn at(&mut self, seconds_after_start: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = START + seconds_after_start;
        self.svm.set_sysvar(&clock);
    }

    /// `offset` seconds from the start of the current week.
    fn in_week(&mut self, offset: i64) {
        let week: Week = self.load(week_key(self.number));
        self.at(week.start_ts - START + offset);
    }

    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        self.svm.expire_blockhash();
        let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| e.meta.logs.join("\n"))
    }

    fn balance(&self, token: Pubkey) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&token).unwrap().data[64..72].try_into().unwrap())
    }

    fn load<T: AccountDeserialize>(&self, address: Pubkey) -> T {
        T::try_deserialize(&mut self.svm.get_account(&address).unwrap().data.as_slice()).unwrap()
    }

    /// A team of `n` members, each holding 2 USDC.
    fn team(&mut self, label: &str, n: usize) -> Squad {
        let team = pda(&[b"team", &name(label)]);
        let admin = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::CreateTeam { name: name(label) }.data(),
            accounts::CreateTeam { admin: admin.pubkey(), config: self.config, team, system_program: system_program::ID }
                .to_account_metas(None),
        );
        self.send(ix, &[&admin]).unwrap();

        let members: Vec<Keypair> = (0..n).map(|_| Keypair::new()).collect();
        let tokens: Vec<Pubkey> = members.iter().map(|_| Pubkey::new_unique()).collect();
        let squad = Squad { team, members, tokens };
        self.top_up(&squad);
        for i in 0..n {
            self.change(&squad, i, true).unwrap();
        }
        squad
    }

    /// Resets every member to exactly 2 USDC.
    fn top_up(&mut self, s: &Squad) {
        for (member, token) in s.members.iter().zip(&s.tokens) {
            let data = token_data(self.mint, member.pubkey(), 2 * USDC);
            put(&mut self.svm, *token, data);
        }
    }

    fn change(&mut self, s: &Squad, i: usize, join: bool) -> Result<(), String> {
        let admin = self.admin.insecure_clone();
        let member = s.members[i].pubkey();
        let (config, team) = (self.config, s.team);
        if join {
            let ix = Instruction::new_with_bytes(
                teams::id(),
                &instruction::JoinTeam {}.data(),
                accounts::ChangeTeam { member, admin: admin.pubkey(), config, team }.to_account_metas(None),
            );
            self.send(ix, &[&admin, &s.members[i]])
        } else {
            let ix = Instruction::new_with_bytes(
                teams::id(),
                &instruction::LeaveTeam {}.data(),
                accounts::RemoveMember { member, admin: admin.pubkey(), config, team }.to_account_metas(None),
            );
            self.send(ix, &[&admin])
        }
    }

    fn next_week(&mut self) -> Result<(), String> {
        let caller = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::StartWeek {}.data(),
            accounts::StartWeek {
                caller: caller.pubkey(),
                previous: week_key(self.number),
                week: week_key(self.number + 1),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&caller])?;
        self.number += 1;
        Ok(())
    }

    fn deposit(&mut self, s: &Squad, i: usize) -> Result<(), String> {
        let payer = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::DepositStake {}.data(),
            accounts::DepositStake {
                member: s.members[i].pubkey(),
                payer: payer.pubkey(),
                config: self.config,
                week: week_key(self.number),
                season: season_key(),
                team: s.team,
                team_week: team_week(s, self.number),
                mint: self.mint,
                week_vault: vault(s, self.number),
                member_token: s.tokens[i],
                token_program: TOKEN_PROGRAM,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&payer, &s.members[i]])
    }

    fn deposit_all(&mut self, s: &Squad) {
        for i in 0..s.members.len() {
            self.deposit(s, i).unwrap();
        }
    }

    fn finish(&mut self, s: &Squad, i: usize, day: u8) -> Result<(), String> {
        let previous = (self.number > 1).then(|| team_week(s, self.number - 1));
        let oracle = self.oracle.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::CompleteMilestone { day }.data(),
            accounts::CompleteMilestone {
                oracle: oracle.pubkey(),
                config: self.config,
                week: week_key(self.number),
                member: s.members[i].pubkey(),
                team_week: team_week(s, self.number),
                previous,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&oracle])
    }

    fn settle_team(&mut self, s: &Squad) -> Result<(), String> {
        let caller = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::SettleTeamWeek {}.data(),
            accounts::SettleTeamWeek {
                caller: caller.pubkey(),
                config: self.config,
                week: week_key(self.number),
                season: season_key(),
                team_week: team_week(s, self.number),
                mint: self.mint,
                treasury: self.treasury,
                week_vault: vault(s, self.number),
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&caller])
    }

    fn settle_global(&mut self) -> Result<(), String> {
        let caller = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::SettleGlobalWeek {}.data(),
            accounts::SettleGlobalWeek {
                caller: caller.pubkey(),
                week: week_key(self.number),
                season: season_key(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&caller])
    }

    fn settle_season(&mut self) -> Result<(), String> {
        let caller = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::SettleSeason {}.data(),
            accounts::SettleSeason { caller: caller.pubkey(), season: season_key() }.to_account_metas(None),
        );
        self.send(ix, &[&caller])
    }

    fn claim_team(&mut self, s: &Squad, i: usize, number: u32) -> Result<(), String> {
        let member = s.members[i].insecure_clone();
        self.svm.airdrop(&member.pubkey(), 1_000_000_000).unwrap();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::ClaimTeam {}.data(),
            accounts::ClaimTeam {
                member: member.pubkey(),
                config: self.config,
                team_week: team_week(s, number),
                mint: self.mint,
                week_vault: vault(s, number),
                member_token: s.tokens[i],
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&member])
    }

    fn claim_grand(&mut self, s: &Squad, i: usize) -> Result<(), String> {
        let member = s.members[i].insecure_clone();
        self.svm.airdrop(&member.pubkey(), 1_000_000_000).unwrap();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::ClaimGrand {}.data(),
            accounts::ClaimGrand {
                member: member.pubkey(),
                config: self.config,
                week: week_key(self.number),
                team_week: team_week(s, self.number),
                mint: self.mint,
                treasury: self.treasury,
                member_token: s.tokens[i],
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&member])
    }

    fn claim_season(&mut self, s: &Squad, i: usize) -> Result<(), String> {
        let member = s.members[i].insecure_clone();
        self.svm.airdrop(&member.pubkey(), 1_000_000_000).unwrap();
        let ix = Instruction::new_with_bytes(
            teams::id(),
            &instruction::ClaimSeason {}.data(),
            accounts::ClaimSeason {
                member: member.pubkey(),
                config: self.config,
                season: season_key(),
                team_week: team_week(s, self.number),
                mint: self.mint,
                treasury: self.treasury,
                member_token: s.tokens[i],
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&member])
    }
}

fn rejected(result: Result<(), String>, code: &str) {
    let logs = result.expect_err(code);
    assert!(logs.contains(code), "expected {code}, got:\n{logs}");
}

#[test]
fn rank_order_sixth_gets_zero_no_double_finish_and_no_score_without_deposit() {
    let mut w = World::new();
    let s = w.team("Night Owls", 7);
    for i in 0..6 {
        w.deposit(&s, i).unwrap();
    }
    rejected(w.deposit(&s, 0), "AlreadyDeposited");
    w.at(1);
    rejected(w.deposit(&s, 6), "DepositsClosed");
    for i in 0..6 {
        w.finish(&s, i, 0).unwrap();
    }
    let week: TeamWeek = w.load(team_week(&s, 1));
    assert_eq!(week.totals[..6], [5, 4, 3, 2, 1, 0]);
    assert_eq!(week.pot, 12 * USDC);
    rejected(w.finish(&s, 0, 0), "AlreadyFinished");
    rejected(w.finish(&s, 6, 0), "NoDeposit");
    rejected(w.finish(&s, 0, 1), "WrongDay");
}

#[test]
fn fewer_than_five_deposits_sits_out_and_is_refunded() {
    let mut w = World::new();
    let s = w.team("Tiny", 6);
    for i in 0..4 {
        w.deposit(&s, i).unwrap();
    }
    w.at(1);
    rejected(w.finish(&s, 0, 0), "TeamTooSmall");
    w.at(6 * DAY);
    w.settle_team(&s).unwrap();
    w.claim_team(&s, 0, 1).unwrap();
    assert_eq!(w.balance(s.tokens[0]), 2 * USDC);

    // Names are unique.
    let admin = w.admin.insecure_clone();
    let ix = Instruction::new_with_bytes(
        teams::id(),
        &instruction::CreateTeam { name: name("Tiny") }.data(),
        accounts::CreateTeam { admin: admin.pubkey(), config: w.config, team: s.team, system_program: system_program::ID }
            .to_account_metas(None),
    );
    assert!(w.send(ix, &[&admin]).is_err());
}

#[test]
fn winner_of_a_five_member_team_receives_thirty() {
    let mut w = World::new();
    let s = w.team("Red Line", 5);
    w.deposit_all(&s);
    w.at(1);
    for i in 0..3 {
        w.finish(&s, i, 0).unwrap();
    }
    w.at(5 * DAY);
    rejected(w.settle_team(&s), "BeforeRestDay");
    rejected(w.settle_global(), "BeforeRestDay");
    w.at(6 * DAY);
    rejected(w.settle_global(), "TeamsPending");
    w.settle_team(&s).unwrap();
    rejected(w.settle_team(&s), "AlreadySettled");
    w.claim_team(&s, 0, 1).unwrap();
    assert_eq!(w.balance(s.tokens[0]), 30 * USDC);
    rejected(w.claim_team(&s, 0, 1), "NothingToClaim");
    rejected(w.claim_team(&s, 1, 1), "NothingToClaim");
    assert_eq!(w.balance(vault(&s, 1)), 0);

    w.settle_global().unwrap();
    // The only team also wins the grand prize: 50 per member, on top.
    w.claim_grand(&s, 0).unwrap();
    assert_eq!(w.balance(s.tokens[0]), 80 * USDC);
    rejected(w.claim_grand(&s, 0), "NothingToClaim");
}

#[test]
fn a_team_tie_splits_pot_and_bonus_and_no_finish_refunds() {
    let mut w = World::new();
    let tied = w.team("Twins", 5);
    let idle = w.team("Sleepers", 5);
    w.deposit_all(&tied);
    w.deposit_all(&idle);
    w.at(1);
    w.finish(&tied, 0, 0).unwrap();
    w.finish(&tied, 1, 0).unwrap();
    w.at(DAY + 1);
    w.finish(&tied, 1, 1).unwrap();
    w.finish(&tied, 0, 1).unwrap();
    w.at(6 * DAY);
    w.settle_team(&tied).unwrap();
    w.settle_team(&idle).unwrap();
    w.claim_team(&tied, 0, 1).unwrap();
    w.claim_team(&tied, 1, 1).unwrap();
    assert_eq!((w.balance(tied.tokens[0]), w.balance(tied.tokens[1])), (15 * USDC, 15 * USDC));
    w.claim_team(&idle, 3, 1).unwrap();
    assert_eq!(w.balance(idle.tokens[3]), 2 * USDC);
}

#[test]
fn the_global_prize_goes_by_average_so_size_does_not_help() {
    let mut w = World::new();
    let small = w.team("Five", 5);
    let big = w.team("Eight", 8);
    w.deposit_all(&small);
    w.deposit_all(&big);
    // small = 20 / 5 = 4.0; big = 20 / 8 = 2.5.
    w.at(1);
    for i in 0..5 {
        w.finish(&small, i, 0).unwrap();
        w.finish(&big, i, 0).unwrap();
    }
    w.at(DAY + 1);
    w.finish(&small, 0, 1).unwrap();
    w.finish(&big, 0, 1).unwrap();
    w.at(6 * DAY);
    w.settle_team(&big).unwrap();
    w.settle_team(&small).unwrap();
    w.settle_global().unwrap();
    let week: Week = w.load(week_key(1));
    assert_eq!(week.top_teams, vec![small.team]);
    rejected(w.claim_grand(&big, 0), "NotTopTeam");
    w.claim_grand(&small, 4).unwrap();
    assert_eq!(w.balance(small.tokens[4]), 50 * USDC);
}

#[test]
fn tied_teams_split_the_grand_prize() {
    let mut w = World::new();
    let a = w.team("Alpha", 5);
    let b = w.team("Bravo", 5);
    w.deposit_all(&a);
    w.deposit_all(&b);
    w.at(1);
    w.finish(&a, 0, 0).unwrap();
    w.finish(&b, 0, 0).unwrap();
    w.at(6 * DAY);
    w.settle_team(&a).unwrap();
    w.settle_team(&b).unwrap();
    w.settle_global().unwrap();
    w.claim_grand(&a, 2).unwrap();
    w.claim_grand(&b, 2).unwrap();
    assert_eq!((w.balance(a.tokens[2]), w.balance(b.tokens[2])), (25 * USDC, 25 * USDC));
}

#[test]
fn six_days_in_a_row_adds_two_points() {
    let mut w = World::new();
    let s = w.team("Steady", 5);
    w.deposit_all(&s);
    for day in 0..6u8 {
        w.at(i64::from(day) * DAY + 1);
        w.finish(&s, 0, day).unwrap();
    }
    let week: TeamWeek = w.load(team_week(&s, 1));
    assert_eq!(week.totals[0], 6 * 5 + 2);
}

#[test]
fn the_next_week_opens_itself_and_last_place_gets_a_comeback_point() {
    let mut w = World::new();
    let s = w.team("Loop", 5);
    w.deposit_all(&s);
    w.at(1);
    for i in 0..4 {
        w.finish(&s, i, 0).unwrap();
    }
    rejected(w.next_week(), "BeforeRestDay");
    w.at(6 * DAY);
    w.next_week().unwrap();
    let week: Week = w.load(week_key(2));
    assert_eq!((week.week_no, week.start_ts), (2, START + 7 * DAY));

    // Week 1 can still be settled and claimed after week 2 opens.
    w.number = 1;
    w.settle_team(&s).unwrap();
    w.number = 2;
    w.top_up(&s);
    w.deposit_all(&s);
    w.in_week(1);
    // Member 4 finished nothing last week, so gets 5 + 1.
    w.finish(&s, 4, 0).unwrap();
    w.finish(&s, 0, 0).unwrap();
    let week2: TeamWeek = w.load(team_week(&s, 2));
    assert_eq!((week2.totals[4], week2.totals[0]), (6, 4));
    // Unclaimed week-1 prizes do not expire.
    w.claim_team(&s, 0, 1).unwrap();
    assert!(w.balance(s.tokens[0]) >= 30 * USDC);
}

#[test]
fn teams_change_only_between_weeks() {
    let mut w = World::new();
    let s = w.team("Doors", 6);
    for i in 0..5 {
        w.deposit(&s, i).unwrap();
    }
    w.at(1);
    rejected(w.change(&s, 5, false), "MidWeek");
    w.at(6 * DAY);
    w.change(&s, 5, false).unwrap();
    w.change(&s, 5, true).unwrap();
}

#[test]
fn four_weeks_crown_a_season_champion() {
    let mut w = World::new();
    let winners = w.team("Champs", 5);
    let others = w.team("Others", 5);
    for number in 1..=4u32 {
        if number > 1 {
            w.next_week().unwrap();
        }
        w.top_up(&winners);
        w.top_up(&others);
        w.deposit_all(&winners);
        w.deposit_all(&others);
        w.in_week(1);
        w.finish(&winners, 0, 0).unwrap();
        w.finish(&winners, 1, 0).unwrap();
        w.finish(&others, 0, 0).unwrap();
        w.in_week(6 * DAY);
        w.settle_team(&winners).unwrap();
        w.settle_team(&others).unwrap();
        rejected(w.settle_season(), "SeasonNotOver");
        w.settle_global().unwrap();
    }
    w.settle_season().unwrap();
    let season: Season = w.load(season_key());
    assert_eq!(season.champions, vec![winners.team]);
    assert_eq!(season.entries.iter().find(|e| e.team == winners.team).unwrap().wins, 4);

    rejected(w.claim_season(&others, 0), "NotTopTeam");
    w.top_up(&winners);
    w.claim_season(&winners, 3).unwrap();
    assert_eq!(w.balance(winners.tokens[3]), 102 * USDC);
    rejected(w.claim_season(&winners, 3), "NothingToClaim");
}
