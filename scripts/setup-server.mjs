/**
 * Funds the server's treasury (prize funder and fee payer, separate from the
 * deploy wallet) and writes the Supabase secrets to a temporary env file.
 * Usage: node scripts/setup-server.mjs
 */
import { getAccount, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { USDC, connection, loadKey, loadOrCreateKey, readConfig, send, web3, writeConfig } from './lib.mjs';

const admin = loadKey('deployer');
const oracle = loadKey('oracle');
const treasury = loadOrCreateKey('treasury');
const config = readConfig();
const mint = new web3.PublicKey(config.mint);
const SOL = web3.LAMPORTS_PER_SOL;

const have = await connection.getBalance(treasury.publicKey);
if (have < 0.4 * SOL) {
  await send(
    [
      web3.SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: treasury.publicKey,
        lamports: Math.round(0.4 * SOL) - have,
      }),
    ],
    [admin],
  );
}
const account = await getOrCreateAssociatedTokenAccount(connection, admin, mint, treasury.publicKey);
const balance = Number((await getAccount(connection, account.address)).amount);
if (balance < 500 * USDC) {
  await mintTo(connection, admin, mint, account.address, admin, 500 * USDC - balance);
}

writeConfig({ ...config, treasury: treasury.publicKey.toBase58() });
const secret = (key) => JSON.stringify(Array.from(key.secretKey));
writeFileSync(
  fileURLToPath(new URL('../.jdk/secrets.tmp', import.meta.url)),
  `ORACLE_SECRET_KEY=${secret(oracle)}\nTREASURY_SECRET_KEY=${secret(treasury)}\nTEST_USDC_MINT=${config.mint}\n`,
);
console.log('treasury', treasury.publicKey.toBase58(), (await connection.getBalance(treasury.publicKey)) / SOL, 'SOL');
console.log('oracle  ', oracle.publicKey.toBase58(), (await connection.getBalance(oracle.publicKey)) / SOL, 'SOL');
console.log('deployer', (await connection.getBalance(admin.publicKey)) / SOL, 'SOL left');
