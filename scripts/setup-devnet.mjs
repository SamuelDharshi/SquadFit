/**
 * Creates the test USDC mint, funds the oracle and four demo wallets with a little
 * SOL, and gives each demo wallet some test USDC. Safe to run again.
 * Usage: node scripts/setup-devnet.mjs
 */
import {
  createMint,
  getAccount,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from '@solana/spl-token';
import { USDC, address, connection, loadKey, loadOrCreateKey, readConfig, send, web3, writeConfig } from './lib.mjs';
import { PROGRAM_ID } from '../supabase/functions/_shared/program.js';

const admin = loadKey('deployer');
const oracle = loadOrCreateKey('oracle');
const config = readConfig();

let mint = config.mint && new web3.PublicKey(config.mint);
if (!mint) {
  mint = await createMint(connection, admin, admin.publicKey, null, 6);
  console.log('created test USDC mint', mint.toBase58());
}

async function topUp(to, minimum) {
  const balance = await connection.getBalance(to);
  if (balance >= minimum * web3.LAMPORTS_PER_SOL) return;
  await send(
    [
      web3.SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: to,
        lamports: Math.round(minimum * web3.LAMPORTS_PER_SOL) - balance,
      }),
    ],
    [admin],
  );
}

async function holdAtLeast(owner, amount) {
  const account = await getOrCreateAssociatedTokenAccount(connection, admin, mint, owner);
  const have = Number((await getAccount(connection, account.address)).amount);
  if (have < amount * USDC) {
    await mintTo(connection, admin, mint, account.address, admin, amount * USDC - have);
  }
  return account.address;
}

await holdAtLeast(admin.publicKey, 1000);
await topUp(oracle.publicKey, 0.3);

const players = {};
for (const name of ['priya', 'ravi', 'arjun', 'meera']) {
  const wallet = loadOrCreateKey(`player-${name}`);
  await topUp(wallet.publicKey, 0.02);
  await holdAtLeast(wallet.publicKey, 10);
  players[name] = wallet.publicKey.toBase58();
  console.log(name, players[name]);
}

writeConfig({
  programId: PROGRAM_ID,
  mint: mint.toBase58(),
  admin: admin.publicKey.toBase58(),
  oracle: oracle.publicKey.toBase58(),
  players,
});
console.log('mint     ', address(mint.toBase58()));
console.log('oracle   ', oracle.publicKey.toBase58());
console.log('admin SOL', (await connection.getBalance(admin.publicKey)) / web3.LAMPORTS_PER_SOL);
