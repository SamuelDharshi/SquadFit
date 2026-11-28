//! Runs the built program inside LiteSVM (an in-process Solana).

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
use squadfit::{accounts, instruction, DayMilestone, PlayerWeekScore, SeasonWeek};

const USDC: u64 = 1_000_000;
const DAY: i64 = 180;
const START: i64 = 1_000_000;

struct World {
    svm: LiteSVM,
    admin: Keypair,
    oracle: Keypair,
    mint: Pubkey,
    admin_token: Pubkey,
    week: Pubkey,
    vault: Pubkey,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &squadfit::id()).0
}

/// Writes an SPL token program account directly, instead of sending mint instructions.
fn put(svm: &mut LiteSVM, address: Pubkey, data: Vec<u8>) {
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        address,
        Account { lamports, data, owner: TOKEN_PROGRAM, executable: false, rent_epoch: 0 },
    )
    .unwrap();
}

fn mint_data(supply: u64) -> Vec<u8> {
    let mut data = vec![0u8; 82];
    data[36..44].copy_from_slice(&supply.to_le_bytes());
    data[44] = 6; // decimals
    data[45] = 1; // initialised
    data
}

fn token_account(svm: &mut LiteSVM, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
    let address = Pubkey::new_unique();
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint.as_ref());
    data[32..64].copy_from_slice(owner.as_ref());
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data[108] = 1; // initialised
    put(svm, address, data);
    address
}

fn balance(svm: &LiteSVM, token: Pubkey) -> u64 {
    u64::from_le_bytes(svm.get_account(&token).unwrap().data[64..72].try_into().unwrap())
}

fn load<T: AccountDeserialize>(svm: &LiteSVM, address: Pubkey) -> T {
    T::try_deserialize(&mut svm.get_account(&address).unwrap().data.as_slice()).unwrap()
}

fn send(svm: &mut LiteSVM, instruction: Instruction, signer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let message = Message::new_with_blockhash(
        &[instruction],
        Some(&signer.pubkey()),
        &svm.latest_blockhash(),
    );
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(message), &[signer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| e.meta.logs.join("\n"))
}

/// Moves the clock to just inside the given day of the week.
fn go_to_day(world: &mut World, day: i64) {
    let mut clock: Clock = world.svm.get_sysvar();
    clock.unix_timestamp = START + day * DAY + 1;
    world.svm.set_sysvar(&clock);
}

fn setup(prize: u64) -> World {
    let mut svm = LiteSVM::new();
    svm.add_program(
        squadfit::id(),
        include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/squadfit.so")),
    )
    .unwrap();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    svm.airdrop(&admin.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&oracle.pubkey(), 10_000_000_000).unwrap();

    let mint = Pubkey::new_unique();
    put(&mut svm, mint, mint_data(1_000 * USDC));
    let admin_token = token_account(&mut svm, mint, admin.pubkey(), 100 * USDC);
    let week = pda(&[b"week", admin.pubkey().as_ref(), &1u32.to_le_bytes()]);
    let vault = pda(&[b"prize", week.as_ref()]);

    let mut world = World { svm, admin, oracle, mint, admin_token, week, vault };
    go_to_day(&mut world, 0);
    let ix = Instruction::new_with_bytes(
        squadfit::id(),
        &instruction::StartWeek {
            week_number: 1,
            oracle: world.oracle.pubkey(),
            start_ts: START,
            day_seconds: DAY,
            prize_amount: prize,
        }
        .data(),
        accounts::StartWeek {
            admin: world.admin.pubkey(),
            week,
            mint,
            vault,
            admin_token,
            token_program: TOKEN_PROGRAM,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut world.svm, ix, &world.admin).unwrap();
    world
}

fn complete_as(world: &mut World, signer: &Keypair, player: Pubkey, day: u8) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        squadfit::id(),
        &instruction::CompleteMilestone { day }.data(),
        accounts::CompleteMilestone {
            oracle: signer.pubkey(),
            week: world.week,
            player,
            milestone: pda(&[b"day", world.week.as_ref(), &[day]]),
            score: pda(&[b"score", world.week.as_ref(), player.as_ref()]),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut world.svm, ix, signer)
}

fn complete(world: &mut World, player: Pubkey, day: u8) -> Result<(), String> {
    let oracle = world.oracle.insecure_clone();
    complete_as(world, &oracle, player, day)
}

fn settle(world: &mut World) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        squadfit::id(),
        &instruction::SettleWeek {}.data(),
        accounts::SettleWeek { caller: world.admin.pubkey(), week: world.week }
            .to_account_metas(None),
    );
    send(&mut world.svm, ix, &world.admin)
}

fn claim(world: &mut World, winner: &Keypair, token: Pubkey) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        squadfit::id(),
        &instruction::ClaimPrize {}.data(),
        accounts::ClaimPrize {
            winner: winner.pubkey(),
            week: world.week,
            mint: world.mint,
            vault: world.vault,
            winner_token: token,
            token_program: TOKEN_PROGRAM,
        }
        .to_account_metas(None),
    );
    send(&mut world.svm, ix, winner)
}

fn score(world: &World, player: Pubkey) -> u8 {
    load::<PlayerWeekScore>(&world.svm, pda(&[b"score", world.week.as_ref(), player.as_ref()])).total
}

#[test]
fn rank_order_gives_5_4_3_2_1_and_sixth_gets_0() {
    let mut world = setup(20 * USDC);
    assert_eq!(balance(&world.svm, world.vault), 20 * USDC);

    let players: Vec<Pubkey> = (0..6).map(|_| Pubkey::new_unique()).collect();
    for player in &players {
        complete(&mut world, *player, 0).unwrap();
    }
    let points: Vec<u8> = players.iter().map(|p| score(&world, *p)).collect();
    assert_eq!(points, vec![5, 4, 3, 2, 1, 0]);

    let day: DayMilestone = load(&world.svm, pda(&[b"day", world.week.as_ref(), &[0]]));
    assert_eq!(day.finish_count, 6);
    assert_eq!(day.first_five.to_vec(), players[..5].to_vec());
}

#[test]
fn double_completion_wrong_day_and_wrong_signer_are_rejected() {
    let mut world = setup(20 * USDC);
    let player = Pubkey::new_unique();
    complete(&mut world, player, 0).unwrap();
    assert!(complete(&mut world, player, 0).unwrap_err().contains("AlreadyCompleted"));
    assert!(complete(&mut world, player, 1).unwrap_err().contains("WrongDay"));

    let stranger = Keypair::new();
    world.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let error = complete_as(&mut world, &stranger, Pubkey::new_unique(), 0).unwrap_err();
    assert!(error.contains("NotTheOracle"), "{error}");

    go_to_day(&mut world, 6);
    assert!(complete(&mut world, player, 5).unwrap_err().contains("RestDay"));
}

#[test]
fn settle_before_saturday_is_rejected() {
    let mut world = setup(20 * USDC);
    go_to_day(&mut world, 5);
    assert!(settle(&mut world).unwrap_err().contains("BeforeRestDay"));
    go_to_day(&mut world, 6);
    settle(&mut world).unwrap();
    assert!(settle(&mut world).unwrap_err().contains("WeekSettled"));
}

#[test]
fn a_tie_splits_the_prize_and_each_winner_claims_once() {
    // An odd amount, to check the remainder.
    let mut world = setup(20 * USDC + 1);
    let a = Keypair::new();
    let b = Keypair::new();
    let loser = Keypair::new();
    for k in [&a, &b, &loser] {
        world.svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
    }
    // Day 0: a, b, loser = 5, 4, 3. Day 1: b, a = 5, 4. So a and b tie on 9.
    for player in [&a, &b, &loser] {
        complete(&mut world, player.pubkey(), 0).unwrap();
    }
    go_to_day(&mut world, 1);
    for player in [&b, &a] {
        complete(&mut world, player.pubkey(), 1).unwrap();
    }

    let (mint, vault) = (world.mint, world.vault);
    let a_token = token_account(&mut world.svm, mint, a.pubkey(), 0);
    let b_token = token_account(&mut world.svm, mint, b.pubkey(), 0);
    let loser_token = token_account(&mut world.svm, mint, loser.pubkey(), 0);

    assert!(claim(&mut world, &a, a_token).unwrap_err().contains("NotSettled"));
    go_to_day(&mut world, 6);
    settle(&mut world).unwrap();

    let week: SeasonWeek = load(&world.svm, world.week);
    assert_eq!(week.top_score, 9);
    assert_eq!(week.winners.len(), 2);

    assert!(claim(&mut world, &loser, loser_token).unwrap_err().contains("NotAWinner"));
    claim(&mut world, &a, a_token).unwrap();
    assert!(claim(&mut world, &a, a_token).unwrap_err().contains("AlreadyClaimed"));
    claim(&mut world, &b, b_token).unwrap();

    let mut got = [balance(&world.svm, a_token), balance(&world.svm, b_token)];
    got.sort();
    assert_eq!(got, [10 * USDC, 10 * USDC + 1]);
    assert_eq!(balance(&world.svm, vault), 0);
}

#[test]
fn nobody_scored_so_the_admin_reclaims() {
    let mut world = setup(20 * USDC);
    go_to_day(&mut world, 6);
    settle(&mut world).unwrap();
    let ix = Instruction::new_with_bytes(
        squadfit::id(),
        &instruction::ReclaimPrize {}.data(),
        accounts::ReclaimPrize {
            admin: world.admin.pubkey(),
            week: world.week,
            mint: world.mint,
            vault: world.vault,
            admin_token: world.admin_token,
            token_program: TOKEN_PROGRAM,
        }
        .to_account_metas(None),
    );
    send(&mut world.svm, ix, &world.admin).unwrap();
    assert_eq!(balance(&world.svm, world.admin_token), 100 * USDC);
}
