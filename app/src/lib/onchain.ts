/** Wallet linking and signing (devnet). */
import { Connection, Transaction, clusterApiUrl } from '@solana/web3.js';
import { Buffer } from 'buffer';

import { callFunction } from './supabase';
import { connectAndSign, signTransaction } from './wallet';

const connection = new Connection(clusterApiUrl('devnet'), 'confirmed');

export const explorerAddress = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;

export const explorerTx = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

/** Connects the wallet and proves to the server that this user holds it. */
export async function linkWallet(userId: string): Promise<string> {
  // Must match the message in the wallet function.
  const { address, signature } = await connectAndSign(
    `SquadFit: link this wallet to account ${userId}`,
  );
  await callFunction('wallet', {
    action: 'link',
    address,
    signature: Buffer.from(signature).toString('base64'),
  });
  return address;
}

export const unlinkWallet = () => callFunction('wallet', { action: 'unlink' });

/** Signs a server-built transaction in the wallet and sends it. */
export async function signAndSubmit(transaction: string): Promise<string> {
  const signed = await signTransaction(Transaction.from(Buffer.from(transaction, 'base64')));
  return connection.sendRawTransaction(signed.serialize());
}
