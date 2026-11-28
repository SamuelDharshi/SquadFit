/**
 * Server side of the Solana program. Devnet only.
 *
 * Secrets: ORACLE_SECRET_KEY (signs completions), TREASURY_SECRET_KEY (funds
 * prizes and pays fees), TEST_USDC_MINT.
 */
import { Buffer } from 'node:buffer';
import * as web3 from 'npm:@solana/web3.js@1.99.0';
import { HttpError, admin, env } from './http.ts';
import { squadfit } from './program.js';

(globalThis as { Buffer?: unknown }).Buffer ??= Buffer;

export { web3 };
export const program = squadfit(web3);
export const connection = new web3.Connection(
  Deno.env.get('SOLANA_RPC_URL') || 'https://api.devnet.solana.com',
  'confirmed',
);
export const USDC = 1_000_000;

const keypair = (name: string) =>
  web3.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env(name))));

export const oracle = () => keypair('ORACLE_SECRET_KEY');
export const treasury = () => keypair('TREASURY_SECRET_KEY');
export const mint = () => new web3.PublicKey(env('TEST_USDC_MINT'));

const ASSOCIATED_TOKEN_PROGRAM = new web3.PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

export const tokenAddress = (owner: web3.PublicKey) =>
  web3.PublicKey.findProgramAddressSync(
    [owner.toBytes(), program.tokenProgram.toBytes(), mint().toBytes()],
    ASSOCIATED_TOKEN_PROGRAM,
  )[0];

/** Creates the owner's USDC account if it does not exist yet. */
export const createTokenAccount = (payer: web3.PublicKey, owner: web3.PublicKey) =>
  new web3.TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: tokenAddress(owner), isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint(), isSigner: false, isWritable: false },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: program.tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]), // "create idempotent"
  });

/** Sends and confirms by polling: edge functions have no long-lived sockets. */
export async function send(
  instructions: web3.TransactionInstruction[],
  signers: web3.Keypair[],
): Promise<string> {
  const transaction = new web3.Transaction().add(...instructions);
  transaction.feePayer = signers[0].publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  transaction.sign(...signers);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  await confirm(signature);
  return signature;
}

export async function confirm(signature: string) {
  for (let i = 0; i < 40; i++) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const status = value[0];
    if (status?.err) throw new HttpError(409, 'transaction_failed');
    if (status && status.confirmationStatus !== 'processed') return;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw new HttpError(504, 'transaction_not_confirmed');
}

export interface Week {
  id: number;
  starts_at: string;
  day_seconds: number;
  prize_amount: number;
  chain_address: string | null;
  settled_at: string | null;
}

export async function readWeek(id: number): Promise<Week> {
  const { data, error } = await admin().from('season_weeks').select('*').eq('id', id).single();
  if (error) throw new HttpError(404, 'unknown_week');
  return data;
}

/** The on-chain account for a database week, creating and funding it if needed. */
export async function ensureWeek(week: Week): Promise<web3.PublicKey> {
  const funder = treasury();
  const address = program.weekAddress(funder.publicKey, week.id);
  if (week.chain_address) return new web3.PublicKey(week.chain_address);

  let signature: string | null = null;
  if (!(await connection.getAccountInfo(address))) {
    signature = await send(
      [
        program.startWeek({
          admin: funder.publicKey,
          number: week.id,
          oracle: oracle().publicKey,
          mint: mint(),
          adminToken: tokenAddress(funder.publicKey),
          startTs: Math.floor(Date.parse(week.starts_at) / 1000),
          daySeconds: week.day_seconds,
          prize: Math.round(Number(week.prize_amount) * USDC),
        }),
      ],
      [funder],
    );
  }
  const { error } = await admin()
    .from('season_weeks')
    .update({ chain_address: address.toBase58(), ...(signature ? { start_tx: signature } : {}) })
    .eq('id', week.id);
  if (error) throw error;
  return address;
}

export async function walletOf(userId: string): Promise<web3.PublicKey> {
  const { data } = await admin()
    .from('profiles')
    .select('wallet_address')
    .eq('id', userId)
    .single();
  if (!data?.wallet_address) throw new HttpError(409, 'wallet_required');
  return new web3.PublicKey(data.wallet_address);
}

// MilestoneCompleted { week, player, day: u8, rank: u32, points: u8 }
const COMPLETED_EVENT = [44, 25, 3, 4, 74, 141, 142, 66];

/** Reads the position the program assigned from the transaction that did it. */
export async function completionFrom(
  signature: string,
  player: web3.PublicKey,
): Promise<{ day: number; rank: number; points: number } | null> {
  const found = await connection.getTransaction(signature, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  });
  for (const line of found?.meta?.logMessages ?? []) {
    if (!line.startsWith('Program data: ')) continue;
    const data = Buffer.from(line.slice('Program data: '.length), 'base64');
    if (!COMPLETED_EVENT.every((byte, i) => data[i] === byte)) continue;
    if (!new web3.PublicKey(data.subarray(40, 72)).equals(player)) continue;
    return { day: data[72], rank: data.readUInt32LE(73), points: data[77] };
  }
  return null;
}
