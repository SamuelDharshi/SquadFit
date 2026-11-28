/** Shared by the devnet scripts. Secret keys live in ../.jdk/keys (git-ignored). */
import * as web3 from '@solana/web3.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export { web3 };
const KEYS = fileURLToPath(new URL('../.jdk/keys/', import.meta.url));
export const CONFIG = fileURLToPath(new URL('./devnet.json', import.meta.url));
export const connection = new web3.Connection(
  process.env.RPC_URL || web3.clusterApiUrl('devnet'),
  'confirmed',
);

export function loadKey(name) {
  return web3.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`${KEYS}${name}.json`))));
}

export function loadOrCreateKey(name) {
  mkdirSync(KEYS, { recursive: true });
  const path = `${KEYS}${name}.json`;
  if (!existsSync(path)) {
    writeFileSync(path, JSON.stringify(Array.from(web3.Keypair.generate().secretKey)));
  }
  return loadKey(name);
}

export const readConfig = () => (existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG)) : {});
export const writeConfig = (config) => writeFileSync(CONFIG, `${JSON.stringify(config, null, 2)}\n`);

export const send = (instructions, signers) =>
  web3.sendAndConfirmTransaction(connection, new web3.Transaction().add(...instructions), signers, {
    commitment: 'confirmed',
  });

export const tx = (signature) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
export const address = (key) => `https://explorer.solana.com/address/${key}?cluster=devnet`;
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const USDC = 1_000_000;
