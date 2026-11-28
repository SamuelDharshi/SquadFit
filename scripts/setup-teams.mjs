/**
 * One-off devnet setup for the teams program, safe to run again:
 * initialises it, funds the prize treasury, and gives every test wallet SOL and
 * 2 test USDC. Run after deploying. Usage: node scripts/setup-teams.mjs
 */
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { teamsProgram } from '../supabase/functions/_shared/teams-program.js';
import { USDC, address, connection, loadKey, loadOrCreateKey, readConfig, send, sleep, tx, web3, writeConfig } from './lib.mjs';

export const PLAYERS = [
  'aanya', 'dev', 'isha', 'kabir', 'nila',
  'rohan', 'sana', 'tarun', 'uma', 'vikram',
];
const TREASURY_USDC = 5_000 * USDC;
const SOL = web3.LAMPORTS_PER_SOL;

const deployer = loadKey('deployer');
const server = loadKey('treasury');
const oracle = loadKey('oracle');
const config = readConfig();
const mint = new web3.PublicKey(config.mint);
const teams = teamsProgram(web3);

if (!(await connection.getAccountInfo(teams.programId))) {
  throw new Error(`The teams program is not deployed at ${teams.programId}.`);
}

async function topUpSol(to, wanted) {
  const have = await connection.getBalance(to);
  if (have >= wanted) return;
  const lamports = Math.round(wanted - have);
  await send([web3.SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: to, lamports })], [deployer]);
}

const tokenBalance = (account) =>
  connection
    .getTokenAccountBalance(account)
    .then((r) => Number(r.value.amount))
    .catch(() => 0);

// The server key is the program admin and pays rent for weeks and teams.
await topUpSol(server.publicKey, 0.15 * SOL);
await topUpSol(oracle.publicKey, 0.02 * SOL);

if (!(await connection.getAccountInfo(teams.config))) {
  const signature = await send(
    [teams.initialize({ admin: server.publicKey, mint, oracle: oracle.publicKey })],
    [server],
  );
  console.log('initialised', tx(signature));
}

const missing = TREASURY_USDC - (await tokenBalance(teams.treasury));
if (missing > 0) {
  const signature = await send([createMintToInstruction(mint, teams.treasury, deployer.publicKey, missing)], [deployer]);
  console.log('treasury funded', tx(signature));
}

for (const name of PLAYERS) {
  const player = loadOrCreateKey(`player-${name}`);
  const account = getAssociatedTokenAddressSync(mint, player.publicKey);
  // Members pay no fees; this only makes the wallet exist.
  await topUpSol(player.publicKey, 0.001 * SOL);
  const need = 2 * USDC - (await tokenBalance(account));
  if (need > 0) {
    await send(
      [
        createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, account, player.publicKey, mint),
        createMintToInstruction(mint, account, deployer.publicKey, need),
      ],
      [deployer],
    );
  }
  console.log(name.padEnd(7), player.publicKey.toBase58());
  await sleep(2500);
}

writeConfig({ ...config, teamsProgramId: teams.programId.toBase58() });
console.log('program ', address(teams.programId));
console.log('treasury', address(teams.treasury), (await tokenBalance(teams.treasury)) / USDC, 'USDC');
console.log('deployer', (await connection.getBalance(deployer.publicKey)) / SOL, 'SOL left');
