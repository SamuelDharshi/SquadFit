/** Browser wallets: the Phantom or Solflare extension. */
import { PublicKey, Transaction } from '@solana/web3.js';

interface BrowserWallet {
  connect(): Promise<unknown>;
  publicKey: PublicKey | null;
  signMessage(message: Uint8Array, encoding?: string): Promise<{ signature: Uint8Array } | Uint8Array>;
  signTransaction(transaction: Transaction): Promise<Transaction>;
}

function provider(): BrowserWallet {
  const w = window as unknown as {
    phantom?: { solana?: BrowserWallet };
    solflare?: BrowserWallet;
    solana?: BrowserWallet;
  };
  const found = w.phantom?.solana ?? w.solflare ?? w.solana;
  if (!found) throw new Error('no_wallet_found');
  return found;
}

export async function connectAndSign(
  message: string,
): Promise<{ address: string; signature: Uint8Array }> {
  const wallet = provider();
  await wallet.connect();
  const signed = await wallet.signMessage(new TextEncoder().encode(message), 'utf8');
  return {
    address: wallet.publicKey!.toString(),
    signature: signed instanceof Uint8Array ? signed : signed.signature,
  };
}

export async function signTransaction(transaction: Transaction): Promise<Transaction> {
  const wallet = provider();
  await wallet.connect();
  return wallet.signTransaction(transaction);
}
