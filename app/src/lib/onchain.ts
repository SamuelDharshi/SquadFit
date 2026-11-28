/** Everything the app does on Solana (devnet). */
import { Connection, Transaction, clusterApiUrl } from '@solana/web3.js';
import { Buffer } from 'buffer';

import { callFunction } from './supabase';
import { connectAndSign, signTransaction } from './wallet';

const connection = new Connection(clusterApiUrl('devnet'), 'confirmed');

const call = <T>(action: string, extra: Record<string, unknown> = {}) =>
  callFunction<T>('chain', { action, ...extra });

export const explorerAddress = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;

/** Connects the wallet and proves to the server that this user holds it. */
export async function linkWallet(userId: string): Promise<string> {
  // Must match linkMessage() in the chain function.
  const { address, signature } = await connectAndSign(
    `SquadFit: link this wallet to account ${userId}`,
  );
  await call('link_wallet', { address, signature: Buffer.from(signature).toString('base64') });
  return address;
}

export const unlinkWallet = () => call('unlink_wallet');

export const settleWeek = (weekId: number) => call('settle', { weekId });

/** The winner signs in their wallet; the prize moves from the vault to them. */
export async function claimPrize(weekId: number): Promise<string> {
  const { transaction } = await call<{ transaction: string }>('claim_transaction', { weekId });
  const signature = await submit(transaction);
  await call('claim_confirm', { weekId, signature });
  return signature;
}

/** Signs a server-built transaction in the wallet and sends it. */
async function submit(transaction: string): Promise<string> {
  const signed = await signTransaction(Transaction.from(Buffer.from(transaction, 'base64')));
  return connection.sendRawTransaction(signed.serialize());
}

export const squadCall = <T>(action: string, extra: Record<string, unknown> = {}) =>
  callFunction<T>('squad', { action, ...extra });

export async function signAndSend(action: string, extra: Record<string, unknown>): Promise<string> {
  const { transaction } = await squadCall<{ transaction: string }>(action, extra);
  return submit(transaction);
}

export const getTestUsdc = () => squadCall<{ balance: number }>('faucet');

export const explorerTx = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
