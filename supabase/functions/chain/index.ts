/** Wallet linking, demo weeks, settlement and prize claims. */
import { Buffer } from 'node:buffer';
import nacl from 'npm:tweetnacl@1.0.3';
import {
  USDC,
  confirm,
  connection,
  createTokenAccount,
  ensureWeek,
  mint,
  oracle,
  program,
  readWeek,
  send,
  tokenAddress,
  treasury,
  walletOf,
  web3,
} from '../_shared/chain.ts';
import { HttpError, admin, serve, type Ctx } from '../_shared/http.ts';

export const linkMessage = (userId: string) => `SquadFit: link this wallet to account ${userId}`;

/** Attaches a wallet only after it has signed for this account. */
async function linkWallet({ userId, body }: Ctx) {
  let address: web3.PublicKey;
  try {
    address = new web3.PublicKey(String(body.address));
  } catch {
    throw new HttpError(400, 'invalid_wallet');
  }
  const signature = Uint8Array.from(Buffer.from(String(body.signature ?? ''), 'base64'));
  const message = new TextEncoder().encode(linkMessage(userId));
  if (signature.length !== 64 || !nacl.sign.detached.verify(message, signature, address.toBytes())) {
    throw new HttpError(401, 'bad_signature');
  }
  const { error } = await admin()
    .from('profiles')
    .update({ wallet_address: address.toBase58() })
    .eq('id', userId);
  if (error) throw new HttpError(409, error.code === '23505' ? 'wallet_in_use' : error.message);
  return { address: address.toBase58() };
}

async function unlinkWallet({ userId }: Ctx) {
  const { error } = await admin().from('profiles').update({ wallet_address: null }).eq('id', userId);
  if (error) throw error;
  return { ok: true };
}

/** Demo weeks only: opens a short week and funds its prize on-chain. */
async function startDemoWeek({ db }: Ctx) {
  const { data, error } = await db.rpc('start_demo_week', {
    p_day_seconds: 180,
    p_effort_scale: 0.02,
  });
  if (error) throw new HttpError(409, error.message);
  const week = await readWeek(data.id);
  const address = await ensureWeek(week);
  return { week: await readWeek(data.id), address: address.toBase58() };
}

async function settle({ body }: Ctx) {
  const week = await readWeek(Number(body.weekId));
  const address = await ensureWeek(week);
  let info = await connection.getAccountInfo(address);
  let state = program.decodeWeek(info!.data);
  let signature: string | null = null;
  if (!state.settled) {
    const signer = oracle();
    try {
      signature = await send(
        [program.settleWeek({ caller: signer.publicKey, week: address })],
        [signer],
      );
    } catch (error) {
      if (String((error as Error).message).includes('BeforeRestDay')) {
        throw new HttpError(409, 'before_rest_day');
      }
      throw new HttpError(502, 'solana_failed');
    }
    info = await connection.getAccountInfo(address);
    state = program.decodeWeek(info!.data);
  }
  const count = state.winners.length;
  const winners = state.winners.map((wallet: web3.PublicKey, i: number) => ({
    wallet: wallet.toBase58(),
    amount: (Math.floor(state.prize / count) + (i === 0 ? state.prize % count : 0)) / USDC,
  }));
  const { error } = await admin().rpc('record_chain_settlement', {
    p_week_id: week.id,
    p_winners: winners,
    p_tx: signature,
  });
  if (error) throw error;
  return { signature, winners };
}

async function myPrize(userId: string, weekId: number) {
  const week = await readWeek(weekId);
  if (!week.chain_address) throw new HttpError(409, 'nothing_to_claim');
  const address = new web3.PublicKey(week.chain_address);
  const state = program.decodeWeek((await connection.getAccountInfo(address))!.data);
  const winner = await walletOf(userId);
  const index = state.winners.findIndex((w: web3.PublicKey) => w.equals(winner));
  if (!state.settled || index < 0) throw new HttpError(409, 'nothing_to_claim');
  return { address, winner, claimed: (state.claimed & (1 << index)) !== 0 };
}

/**
 * Builds the claim for the winner's wallet to sign. The treasury pays the fee, so
 * the winner needs no SOL. Changing the transaction would void its signature.
 */
async function claimTransaction({ userId, body }: Ctx) {
  const { address, winner, claimed } = await myPrize(userId, Number(body.weekId));
  if (claimed) throw new HttpError(409, 'nothing_to_claim');
  const payer = treasury();
  const transaction = new web3.Transaction().add(
    createTokenAccount(payer.publicKey, winner),
    program.claimPrize({ winner, week: address, mint: mint(), winnerToken: tokenAddress(winner) }),
  );
  transaction.feePayer = payer.publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  transaction.partialSign(payer);
  return {
    transaction: Buffer.from(transaction.serialize({ requireAllSignatures: false })).toString('base64'),
  };
}

async function claimConfirm({ userId, body }: Ctx) {
  const signature = String(body.signature);
  await confirm(signature);
  const { claimed } = await myPrize(userId, Number(body.weekId));
  if (!claimed) throw new HttpError(409, 'claim_not_found');
  const { error } = await admin()
    .from('season_winners')
    .update({ claimed_at: new Date().toISOString(), claim_tx: signature })
    .match({ week_id: Number(body.weekId), user_id: userId });
  if (error) throw error;
  return { signature };
}

const actions: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  link_wallet: linkWallet,
  unlink_wallet: unlinkWallet,
  start_demo_week: startDemoWeek,
  settle,
  claim_transaction: claimTransaction,
  claim_confirm: claimConfirm,
};

serve(async (ctx) => {
  const action = actions[String(ctx.body.action)];
  if (!action) throw new HttpError(400, 'unknown_action');
  return await action(ctx);
});
