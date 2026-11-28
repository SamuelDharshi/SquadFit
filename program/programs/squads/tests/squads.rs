//! Runs the built squads program inside LiteSVM.

use anchor_lang::{
    prelude::{AccountMeta, Clock, Pubkey},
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
use squads::{accounts, instruction, Squad, SquadWeek, Streak};

const USDC: u64 = 1_000_000;
const WEEK: i64 = 600;
const START: i64 = 1_000_000;
const ID: [u8; 16] = [7; 16];
const GOAL: u32 = 50_000;

struct World {
    svm: LiteSVM,
    authority: Keypair,
    oracle: Keypair,
    mint: Pubkey,
    squad: Pubkey,
    vault: Pubkey,
    members: Vec<Keypair>,
    tokens: Vec<Pubkey>,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &squads::id()).0
}

fn put(svm: &mut LiteSVM, address: Pubkey, data: Vec<u8>) {
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        address,
        Account { lamports, data, owner: TOKEN_PROGRAM, executable: false, rent_epoch: 0 },
    )
    .unwrap();
}

fn token_account(svm: &mut LiteSVM, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
    let address = Pubkey::new_unique();
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint.as_ref());
    data[32..64].copy_from_slice(owner.as_ref());
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data[108] = 1;
    put(svm, address, data);
    address
}

impl World {
    fn balance(&self, i: usize) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&self.tokens[i]).unwrap().data[64..72].try_into().unwrap())
    }

    fn load<T: AccountDeserialize>(&self, address: Pubkey) -> T {
        T::try_deserialize(&mut self.svm.get_account(&address).unwrap().data.as_slice()).unwrap()
    }

    fn week_pda(&self, week: u32) -> Pubkey {
        pda(&[b"squad_week", self.squad.as_ref(), &week.to_le_bytes()])
    }

    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
        self.svm.expire_blockhash();
        let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| e.meta.logs.join("\n"))
    }

    fn at(&mut self, seconds_after_start: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = START + seconds_after_start;
        self.svm.set_sysvar(&clock);
    }

    fn join(&mut self, i: usize) -> Result<(), String> {
        let member = self.members[i].insecure_clone();
        let authority = self.authority.insecure_clone();
        let ix = Instruction::new_with_bytes(
            squads::id(),
            &instruction::JoinSquad {}.data(),
            accounts::JoinSquad {
                member: member.pubkey(),
                authority: authority.pubkey(),
                squad: self.squad,
                streak: pda(&[b"streak", member.pubkey().as_ref()]),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&authority, &member])
    }

    fn pledge(&mut self, i: usize) -> Result<(), String> {
        let member = self.members[i].insecure_clone();
        let payer = self.authority.insecure_clone();
        let ix = Instruction::new_with_bytes(
            squads::id(),
            &instruction::Pledge { week: 1 }.data(),
            accounts::Pledge {
                member: member.pubkey(),
                payer: payer.pubkey(),
                squad: self.squad,
                squad_week: self.week_pda(1),
                mint: self.mint,
                vault: self.vault,
                member_token: self.tokens[i],
                token_program: TOKEN_PROGRAM,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&payer, &member])
    }

    fn vouch(&mut self, i: usize, backed: usize, amount: u64) -> Result<(), String> {
        let voucher = self.members[i].insecure_clone();
        let ix = Instruction::new_with_bytes(
            squads::id(),
            &instruction::Vouch { week: 1, member: self.members[backed].pubkey(), amount }.data(),
            accounts::VouchFor {
                voucher: voucher.pubkey(),
                squad: self.squad,
                squad_week: self.week_pda(1),
                mint: self.mint,
                vault: self.vault,
                voucher_token: self.tokens[i],
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&voucher])
    }

    fn report(&mut self, i: usize, progress: u32) -> Result<(), String> {
        let oracle = self.oracle.insecure_clone();
        let ix = Instruction::new_with_bytes(
            squads::id(),
            &instruction::ReportProgress { week: 1, member: self.members[i].pubkey(), progress }.data(),
            accounts::ReportProgress { oracle: oracle.pubkey(), squad: self.squad, squad_week: self.week_pda(1) }
                .to_account_metas(None),
        );
        self.send(ix, &[&oracle])
    }

    fn settle(&mut self, pledgers: &[usize]) -> Result<(), String> {
        let caller = self.authority.insecure_clone();
        let mut metas = accounts::SettleSquadWeek {
            caller: caller.pubkey(),
            squad: self.squad,
            squad_week: self.week_pda(1),
            system_program: system_program::ID,
        }
        .to_account_metas(None);
        for i in pledgers {
            metas.push(AccountMeta::new(pda(&[b"streak", self.members[*i].pubkey().as_ref()]), false));
        }
        let ix = Instruction::new_with_bytes(squads::id(), &instruction::SettleSquadWeek { week: 1 }.data(), metas);
        self.send(ix, &[&caller])
    }

    fn claim(&mut self, i: usize) -> Result<(), String> {
        let member = self.members[i].insecure_clone();
        let ix = Instruction::new_with_bytes(
            squads::id(),
            &instruction::ClaimSquad { week: 1 }.data(),
            accounts::ClaimSquad {
                member: member.pubkey(),
                squad: self.squad,
                squad_week: self.week_pda(1),
                mint: self.mint,
                vault: self.vault,
                member_token: self.tokens[i],
                token_program: TOKEN_PROGRAM,
            }
            .to_account_metas(None),
        );
        self.send(ix, &[&member])
    }

    /// Reports, settles and lets everyone claim. Returns balances gained over 10 USDC.
    fn finish(&mut self, totals: &[u32]) -> Vec<i64> {
        self.at(WEEK + 1);
        for (i, total) in totals.iter().enumerate() {
            self.report(i, *total).unwrap();
        }
        let all: Vec<usize> = (0..totals.len()).collect();
        self.settle(&all).unwrap();
        for i in 0..totals.len() {
            let _ = self.claim(i);
        }
        (0..totals.len()).map(|i| self.balance(i) as i64 - 10 * USDC as i64).collect()
    }
}

/// A squad with `n` members, each holding 10 test USDC and pledging 2.
fn setup(n: usize) -> World {
    let mut svm = LiteSVM::new();
    svm.add_program(
        squads::id(),
        include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/squads.so")),
    )
    .unwrap();
    let authority = Keypair::new();
    let oracle = Keypair::new();
    svm.airdrop(&authority.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&oracle.pubkey(), 1_000_000_000).unwrap();
    let mint = Pubkey::new_unique();
    let mut data = vec![0u8; 82];
    data[36..44].copy_from_slice(&(1_000 * USDC).to_le_bytes());
    data[44] = 6;
    data[45] = 1;
    put(&mut svm, mint, data);

    let squad = pda(&[b"squad", authority.pubkey().as_ref(), &ID]);
    let vault = pda(&[b"vault", squad.as_ref()]);
    let members: Vec<Keypair> = (0..n).map(|_| Keypair::new()).collect();
    let tokens = members
        .iter()
        .map(|m| {
            svm.airdrop(&m.pubkey(), 1_000_000_000).unwrap();
            token_account(&mut svm, mint, m.pubkey(), 10 * USDC)
        })
        .collect();
    let mut world = World { svm, authority, oracle, mint, squad, vault, members, tokens };
    world.at(0);

    let signer = world.authority.insecure_clone();
    let ix = Instruction::new_with_bytes(
        squads::id(),
        &instruction::CreateSquad {
            id: ID,
            oracle: world.oracle.pubkey(),
            goal_target: GOAL,
            pledge_amount: 2 * USDC,
            week_seconds: WEEK,
            week: 1,
            week_start: START,
        }
        .data(),
        accounts::CreateSquad {
            authority: signer.pubkey(),
            squad,
            mint,
            vault,
            token_program: TOKEN_PROGRAM,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    world.send(ix, &[&signer]).unwrap();
    for i in 0..n {
        world.join(i).unwrap();
    }
    world
}

fn rejected(result: Result<(), String>, code: &str) {
    let logs = result.expect_err(code);
    assert!(logs.contains(code), "expected {code}, got:\n{logs}");
}

#[test]
fn all_hit_get_their_pledge_and_vouch_back() {
    let mut w = setup(3);
    for i in 0..3 {
        w.pledge(i).unwrap();
    }
    w.vouch(0, 1, USDC).unwrap();
    assert_eq!(w.finish(&[GOAL, GOAL + 1, GOAL * 2]), vec![0, 0, 0]);
}

#[test]
fn one_miss_with_a_voucher_splits_80_20() {
    // Priya, Ravi, Arjun, Meera. Priya vouches Ravi (who misses), Arjun vouches Meera.
    let mut w = setup(4);
    for i in 0..4 {
        w.pledge(i).unwrap();
    }
    w.vouch(0, 1, USDC).unwrap();
    w.vouch(2, 3, USDC).unwrap();
    let gained = w.finish(&[52_000, 42_000, 61_000, 50_000]);
    // Pool 2.5: 2.0 split three ways, 0.5 to Arjun for backing Meera.
    // Priya: +0.666667 share, -0.5 slashed vouch.
    assert_eq!(gained, vec![166_667, -2_000_000, 1_166_667, 666_666]);
    assert_eq!(gained.iter().sum::<i64>(), 0, "money in must equal money out");

    let record: SquadWeek = w.load(w.week_pda(1));
    assert_eq!(record.pool, 2_500_000);
    assert_eq!(record.hit, 0b1101);
    let ravi: Streak = w.load(pda(&[b"streak", w.members[1].pubkey().as_ref()]));
    let priya: Streak = w.load(pda(&[b"streak", w.members[0].pubkey().as_ref()]));
    assert_eq!((priya.current, ravi.current), (1, 0));
    let squad: Squad = w.load(w.squad);
    assert_eq!(squad.week, 2);
    rejected(w.claim(0), "NothingToClaim");
}

#[test]
fn all_miss_refunds_everything() {
    let mut w = setup(2);
    w.pledge(0).unwrap();
    w.pledge(1).unwrap();
    w.vouch(0, 1, 3 * USDC).unwrap();
    assert_eq!(w.finish(&[0, 49_999]), vec![0, 0]);
}

#[test]
fn vouching_rules_are_enforced() {
    let mut w = setup(3);
    w.pledge(0).unwrap();
    w.pledge(1).unwrap();
    rejected(w.vouch(0, 0, USDC), "SelfVouch");
    rejected(w.vouch(0, 2, USDC), "MemberHasNotPledged");
    rejected(w.vouch(0, 1, 6 * USDC), "BadVouchAmount");
    w.vouch(0, 1, USDC).unwrap();
    rejected(w.vouch(1, 0, USDC), "Reciprocal");
    rejected(w.vouch(0, 1, USDC), "DuplicateVouch");
    rejected(w.pledge(0), "AlreadyPledged");
    w.at(WEEK);
    rejected(w.pledge(2), "AfterDeadline");
    rejected(w.vouch(2, 0, USDC), "AfterDeadline");
}

#[test]
fn settlement_waits_for_the_deadline_and_the_oracle() {
    let mut w = setup(2);
    w.pledge(0).unwrap();
    w.pledge(1).unwrap();
    rejected(w.report(0, GOAL), "BeforeDeadline");
    rejected(w.settle(&[0, 1]), "BeforeDeadline");
    w.at(WEEK + 1);
    w.report(0, GOAL).unwrap();
    rejected(w.settle(&[0, 1]), "NotAllReported");
    // The oracle never finishes: after three days everyone is refunded.
    w.at(WEEK + squads::GRACE_SECONDS);
    w.settle(&[]).unwrap();
    w.claim(0).unwrap();
    w.claim(1).unwrap();
    assert_eq!((w.balance(0), w.balance(1)), (10 * USDC, 10 * USDC));
}
