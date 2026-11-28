/**
 * Squad money lives in the squads program. This function builds transactions for
 * the member's wallet to sign (the treasury pays fees), reports weekly totals as
 * the oracle, and copies what the chain says into the database.
 */
import { Buffer } from 'node:buffer';
import {
  USDC,
  confirm,
  connection,
  createTokenAccount,
  mint,
  oracle,
  program,
  send,
  tokenAddress,
  treasury,
  walletOf,
  web3,
} from '../_shared/chain.ts';
import { HttpError, admin, serve, type Ctx } from '../_shared/http.ts';
import { settle } from '../_shared/settlement.ts';
import { squadsProgram } from '../_shared/squads-program.js';

const squads = squadsProgram(web3);

interface SquadRow {
  id: string;
  goal_target: number;
  pledge_amount: number;
  week_length_seconds: number;
  current_week: number;
  week_started_at: string;
  chain_address: string | null;
}

/** The squad row, only if the caller is a member (RLS decides). */
async function mySquad({ db, body }: Ctx): Promise<SquadRow> {
  const { data } = await db.from('squads').select('*').eq('id', String(body.squadId)).maybeSingle();
  if (!data) throw new HttpError(403, 'not_a_member');
  return data;
}

const readSquad = async (address: web3.PublicKey) =>
  squads.decodeSquad((await connection.getAccountInfo(address))!.data);

async function readWeek(address: web3.PublicKey, week: number) {
  const info = await connection.getAccountInfo(squads.weekAddress(address, week));
  return info ? squads.decodeWeek(info.data) : null;
}

/** Opens the squad on-chain the first time it is needed. */
async function ensureSquad(row: SquadRow): Promise<web3.PublicKey> {
  const funder = treasury();
  const address = squads.squadAddress(funder.publicKey, row.id);
  if (!(await connection.getAccountInfo(address))) {
    if (Number(row.pledge_amount) < 1 || Number(row.pledge_amount) > 10) {
      throw new HttpError(409, 'pledge_out_of_range');
    }
    await send(
      [
        squads.createSquad({
          authority: funder.publicKey,
          id: row.id,
          oracle: oracle().publicKey,
          mint: mint(),
          goalTarget: row.goal_target,
          pledge: Math.round(Number(row.pledge_amount) * USDC),
          weekSeconds: row.week_length_seconds,
          week: row.current_week,
          weekStart: Math.floor(Date.parse(row.week_started_at) / 1000),
        }),
      ],
      [funder],
    );
  }
  if (row.chain_address !== address.toBase58()) {
    await admin().from('squads').update({ chain_address: address.toBase58() }).eq('id', row.id);
  }
  return address;
}

/** wallet -> user id, for the given wallets. */
async function usersByWallet(wallets: web3.PublicKey[]): Promise<Map<string, string>> {
  const { data, error } = await admin()
    .from('profiles')
    .select('id, wallet_address')
    .in('wallet_address', wallets.map((w) => w.toBase58()));
  if (error) throw error;
  return new Map(data.map((p) => [p.wallet_address, p.id]));
}

async function stakes(address: web3.PublicKey, weekNumber: number) {
  const state = await readSquad(address);
  const week = await readWeek(address, weekNumber);
  const users = await usersByWallet(state.members);
  const userAt = (i: number) => users.get(state.members[i].toBase58());
  const pledgers = state.members
    .map((wallet: web3.PublicKey, i: number) => ({ wallet, i }))
    .filter(({ i }: { i: number }) => week && week.pledged & (1 << i));
  return { state, week, userAt, pledgers };
}

/** Copies this week's on-chain pledges and vouches into the database. */
async function mirror(row: SquadRow, address: web3.PublicKey, signature: string) {
  const { state, week, userAt, pledgers } = await stakes(address, row.current_week);
  if (!week) return;
  const key = { squad_id: row.id, week: row.current_week };
  const pledges = pledgers
    .filter(({ i }) => userAt(i))
    .map(({ i }) => ({
      ...key,
      user_id: userAt(i),
      amount: state.pledgeAmount / USDC,
      tx_signature: signature,
    }));
  const vouches = week.vouches
    .filter((v) => userAt(v.voucher) && userAt(v.member))
    .map((v) => ({
      ...key,
      voucher_id: userAt(v.voucher),
      member_id: userAt(v.member),
      amount: v.amount / USDC,
      tx_signature: signature,
    }));
  // Rows already copied keep the signature that created them.
  const first = await admin()
    .from('pledges')
    .upsert(pledges, { onConflict: 'squad_id,user_id,week', ignoreDuplicates: true });
  const second = await admin()
    .from('vouches')
    .upsert(vouches, { onConflict: 'squad_id,voucher_id,member_id,week', ignoreDuplicates: true });
  if (first.error ?? second.error) throw first.error ?? second.error;
}

/** Treasury-signed transaction that still needs the member's signature. */
async function forSigning(instructions: web3.TransactionInstruction[]) {
  const payer = treasury();
  const transaction = new web3.Transaction().add(...instructions);
  transaction.feePayer = payer.publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  transaction.partialSign(payer);
  // Fails early, with the program's reason, instead of after the user has signed.
  const test = await connection.simulateTransaction(transaction);
  if (test.value.err) {
    const logs = (test.value.logs ?? []).join('\n');
    const reason = /Error Code: (\w+)/.exec(logs)?.[1];
    if (logs.includes('insufficient funds')) throw new HttpError(409, 'no_usdc');
    console.error(logs);
    throw new HttpError(409, reason ?? 'solana_failed');
  }
  return {
    transaction: Buffer.from(transaction.serialize({ requireAllSignatures: false })).toString('base64'),
  };
}

async function preparePledge(ctx: Ctx) {
  const row = await mySquad(ctx);
  const member = await walletOf(ctx.userId);
  const address = await ensureSquad(row);
  const state = await readSquad(address);
  const payer = treasury().publicKey;
  const instructions = [createTokenAccount(payer, member)];
  if (!state.members.some((m: web3.PublicKey) => m.equals(member))) {
    instructions.push(squads.joinSquad({ member, authority: payer, squad: address }));
  }
  instructions.push(
    squads.pledge({
      member,
      payer,
      squad: address,
      week: state.week,
      mint: mint(),
      memberToken: tokenAddress(member),
    }),
  );
  return await forSigning(instructions);
}

async function prepareVouch(ctx: Ctx) {
  const row = await mySquad(ctx);
  const voucher = await walletOf(ctx.userId);
  const backed = await walletOf(String(ctx.body.memberId)).catch(() => {
    throw new HttpError(409, 'member_has_not_pledged');
  });
  const address = await ensureSquad(row);
  const state = await readSquad(address);
  const payer = treasury().publicKey;
  const instructions = [createTokenAccount(payer, voucher)];
  // A vouch-only member has to join first.
  if (!state.members.some((m: web3.PublicKey) => m.equals(voucher))) {
    instructions.push(squads.joinSquad({ member: voucher, authority: payer, squad: address }));
  }
  instructions.push(
    squads.vouch({
      voucher,
      squad: address,
      week: state.week,
      mint: mint(),
      voucherToken: tokenAddress(voucher),
      member: backed,
      amount: Math.round(Number(ctx.body.amount) * USDC),
    }),
  );
  return await forSigning(instructions);
}

async function confirmStake(ctx: Ctx) {
  const row = await mySquad(ctx);
  const signature = String(ctx.body.signature);
  await confirm(signature);
  await mirror(row, await ensureSquad(row), signature);
  return { signature };
}

/** Oracle reports each pledger's total, then the program settles. */
async function settleWeek(ctx: Ctx) {
  const row = await mySquad(ctx);
  const week = Number(ctx.body.week);
  const { data: done } = await admin()
    .from('settlements')
    .select('result, tx_signature')
    .match({ squad_id: row.id, week })
    .maybeSingle();
  if (done) return { result: done.result, signature: done.tx_signature };
  if (week !== row.current_week) throw new HttpError(409, 'wrong_week');
  if (Date.now() < Date.parse(row.week_started_at) + row.week_length_seconds * 1000) {
    throw new HttpError(409, 'before_deadline');
  }

  const address = await ensureSquad(row);
  const before = await stakes(address, week);
  const progress = await admin().rpc('weekly_progress', { p_squad_id: row.id });
  if (progress.error) throw progress.error;
  const totals = new Map<string, number>(
    (progress.data as { user_id: string; total: number }[]).map((r) => [r.user_id, Number(r.total)]),
  );

  const signer = oracle();
  const reports = before.pledgers
    .filter(({ i }) => !(before.week!.reported & (1 << i)))
    .map(({ wallet, i }) =>
      squads.reportProgress({
        oracle: signer.publicKey,
        squad: address,
        week,
        member: wallet,
        progress: totals.get(before.userAt(i) ?? '') ?? 0,
      }),
    );
  let signature: string;
  try {
    if (reports.length) await send(reports, [signer]);
    signature = await send(
      [
        squads.settleWeek({
          caller: treasury().publicKey,
          squad: address,
          week,
          pledgers: before.pledgers.map((p) => p.wallet),
        }),
      ],
      [treasury()],
    );
  } catch (error) {
    const text = String((error as Error).message);
    if (text.includes('BeforeDeadline')) throw new HttpError(409, 'chain_clock_behind');
    console.error(text);
    throw new HttpError(502, 'solana_failed');
  }

  const after = await stakes(address, week);
  const chainWeek = after.week!;
  const goal = after.state.goalTarget;
  // The per-person breakdown, from the same stakes and totals the program used.
  const breakdown = settle({
    goalTarget: goal,
    pledges: after.pledgers.map(({ i }) => ({
      id: String(i),
      userId: String(i),
      amount: after.state.pledgeAmount / USDC,
    })),
    vouches: chainWeek.vouches.map((v, n) => ({
      id: String(n),
      voucherId: String(v.voucher),
      memberId: String(v.member),
      amount: v.amount / USDC,
    })),
    progress: Object.fromEntries(after.pledgers.map(({ i }) => [String(i), chainWeek.progress[i]])),
  });
  const id = (i: string | number) => after.userAt(Number(i));
  const result = {
    pool: chainWeek.pool / USDC,
    refundedAll: chainWeek.hit === 0,
    pledges: breakdown.pledges.map((p) => ({ ...p, userId: id(p.userId) })),
    vouches: breakdown.vouches.map((v) => ({
      ...v,
      voucherId: id(v.voucherId),
      memberId: id(v.memberId),
    })),
    claimable: chainWeek.claimable
      .map((amount, i) => ({ userId: after.state.members[i] ? id(i) : undefined, amount: amount / USDC }))
      .filter((c) => c.userId && c.amount > 0),
  };

  const streaks = [];
  for (const { wallet, i } of after.pledgers) {
    const info = await connection.getAccountInfo(squads.streakAddress(wallet));
    if (info && id(i)) streaks.push({ userId: id(i), ...squads.decodeStreak(info.data) });
  }
  const { error } = await admin().rpc('record_squad_settlement', {
    p_squad_id: row.id,
    p_week: week,
    p_result: result,
    p_tx: signature,
    p_next_week: after.state.week,
    p_next_start: new Date(after.state.weekStart * 1000).toISOString(),
    p_streaks: streaks,
  });
  if (error) throw error;
  return { result, signature };
}

async function prepareClaim(ctx: Ctx) {
  const row = await mySquad(ctx);
  const member = await walletOf(ctx.userId);
  const address = await ensureSquad(row);
  return await forSigning([
    createTokenAccount(treasury().publicKey, member),
    squads.claim({
      member,
      squad: address,
      week: Number(ctx.body.week),
      mint: mint(),
      memberToken: tokenAddress(member),
    }),
  ]);
}

async function confirmClaim(ctx: Ctx) {
  const row = await mySquad(ctx);
  const week = Number(ctx.body.week);
  const signature = String(ctx.body.signature);
  await confirm(signature);
  const address = await ensureSquad(row);
  const member = await walletOf(ctx.userId);
  const state = await readSquad(address);
  const index = state.members.findIndex((m: web3.PublicKey) => m.equals(member));
  const record = await readWeek(address, week);
  if (index < 0 || !record?.settled || record.claimable[index] !== 0) {
    throw new HttpError(409, 'claim_not_found');
  }
  const { data } = await admin()
    .from('settlements')
    .select('result')
    .match({ squad_id: row.id, week })
    .single();
  const amount = data?.result.claimable.find((c: { userId: string }) => c.userId === ctx.userId)?.amount;
  const { error } = await admin()
    .from('squad_claims')
    .upsert({ squad_id: row.id, week, user_id: ctx.userId, amount: amount ?? 0, tx_signature: signature });
  if (error) throw error;
  return { signature };
}

/** Devnet play: tops a linked wallet up to 20 test USDC. */
async function faucet({ userId }: Ctx) {
  const owner = await walletOf(userId);
  const funder = treasury();
  const to = tokenAddress(owner);
  const balance = await connection
    .getTokenAccountBalance(to)
    .then((r) => Number(r.value.amount))
    .catch(() => 0);
  const missing = 20 * USDC - balance;
  if (missing <= 0) return { signature: null, balance: balance / USDC };
  const data = Buffer.alloc(10);
  data[0] = 12; // TransferChecked
  data.writeBigUInt64LE(BigInt(missing), 1);
  data[9] = 6;
  const transfer = new web3.TransactionInstruction({
    programId: program.tokenProgram,
    keys: [
      { pubkey: tokenAddress(funder.publicKey), isSigner: false, isWritable: true },
      { pubkey: mint(), isSigner: false, isWritable: false },
      { pubkey: to, isSigner: false, isWritable: true },
      { pubkey: funder.publicKey, isSigner: true, isWritable: false },
    ],
    data,
  });
  const signature = await send([createTokenAccount(funder.publicKey, owner), transfer], [funder]);
  return { signature, balance: 20 };
}

const actions: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  prepare_pledge: preparePledge,
  prepare_vouch: prepareVouch,
  confirm_stake: confirmStake,
  settle: settleWeek,
  prepare_claim: prepareClaim,
  confirm_claim: confirmClaim,
  faucet,
};

serve(async (ctx) => {
  const action = actions[String(ctx.body.action)];
  if (!action) throw new HttpError(400, 'unknown_action');
  return await action(ctx);
});
