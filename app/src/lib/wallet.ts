/**
 * Phone wallets (Phantom, Solflare, Seed Vault) through Mobile Wallet Adapter.
 * `wallet.web.ts` replaces this in the browser.
 */
import { transact } from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import { PublicKey, Transaction } from '@solana/web3.js';
import { Buffer } from 'buffer';

const IDENTITY = { name: 'SquadFit' };

const toPublicKey = (base64: string) => new PublicKey(Buffer.from(base64, 'base64'));

/** Opens the wallet once: connect, then sign the message that proves ownership. */
export async function connectAndSign(
  message: string,
): Promise<{ address: string; signature: Uint8Array }> {
  return transact(async (wallet) => {
    const { accounts } = await wallet.authorize({ identity: IDENTITY, chain: 'solana:devnet' });
    const [signed] = await wallet.signMessages({
      addresses: [accounts[0].address],
      payloads: [new TextEncoder().encode(message)],
    });
    // The wallet returns the message with the 64-byte signature appended.
    return { address: toPublicKey(accounts[0].address).toBase58(), signature: signed.slice(-64) };
  });
}

export async function signTransaction(transaction: Transaction): Promise<Transaction> {
  return transact(async (wallet) => {
    await wallet.authorize({ identity: IDENTITY, chain: 'solana:devnet' });
    const [signed] = await wallet.signTransactions({ transactions: [transaction] });
    return signed;
  });
}
