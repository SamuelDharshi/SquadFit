/**
 * Team money lives in the teams program. This builds transactions for the
 * member's wallet to sign, settles weeks and seasons and mirrors the results.
 */
import { Buffer } from 'node:buffer';
import {
  USDC,
  confirm,
  connection,
  createTokenAccount,
  program,
  send,
  tokenAddress,
  walletOf,
  web3,
} from '../_shared/chain.ts';
import { HttpError, admin, serve, type Ctx } from '../_shared/http.ts';
import {
  chainMembers,
  chainSeason,
  chainTeamWeek,
  chainWeek,
  depositTeam,
  ensureTeam,
  ensureWeek,
  mint,
  nextWeek,
  readWeek,
  removeLeavers,
  seasonOf,
  teamOf,
  teams,
  treasury,
  usersByWallet,
  type Team,
} from '../_shared/team-chain.ts';

/** Treasury-signed transaction that still needs the member's signature. */
async function forSigning(instructions: web3.TransactionInstruction[]) {
  const payer = treasury();
  const transaction = new web3.Transaction().add(...instructions);
  transaction.feePayer = payer.publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  transaction.partialSign(payer);
  const test = await connection.simulateTransaction(transaction);
  if (test.value.err) {
    const logs = (test.value.logs ?? []).join('\n');
    if (logs.includes('insufficient funds')) throw new HttpError(409, 'no_usdc');
    console.error(logs);
    throw new HttpError(409, /Error Code: (\w+)/.exec(logs)?.[1] ?? 'solana_failed');
  }
  const bytes = transaction.serialize({ requireAllSignatures: false });
  return { transaction: Buffer.from(bytes).toString('base64') };
}

/** Sends a server-signed instruction, turning program errors into app errors. */
async function sendOrExplain(instruction: web3.TransactionInstruction): Promise<string> {
  try {
    return await send([instruction], [treasury()]);
  } catch (error) {
    const text = String((error as Error).message);
    if (text.includes('BeforeRestDay')) throw new HttpError(409, 'before_rest_day');
    if (text.includes('TeamsPending')) throw new HttpError(409, 'teams_pending');
    if (text.includes('SeasonNotOver')) throw new HttpError(409, 'season_not_over');
    if (text.includes('insufficient funds')) throw new HttpError(409, 'treasury_empty');
    console.error(text);
    throw new HttpError(502, 'solana_failed');
  }
}

async function prepareDeposit({ userId }: Ctx) {
  const team = await teamOf(userId);
  const member = await walletOf(userId);
  const week = await nextWeek();
  if (!week) throw new HttpError(409, 'DepositsClosed');
  await ensureWeek(week);
  const address = await ensureTeam(team);
  await removeLeavers(team, address);

  const payer = treasury().publicKey;
  const instructions = [createTokenAccount(payer, member)];
  if (!(await chainMembers(address)).some((m) => m.equals(member))) {
    instructions.push(teams.joinTeam({ member, admin: payer, team: address }));
  }
  instructions.push(
    teams.deposit({
      member,
      payer,
      week: week.chain_number,
      season: seasonOf(week),
      team: address,
      mint: mint(),
      memberToken: tokenAddress(member),
    }),
  );
  return { ...(await forSigning(instructions)), weekId: week.id };
}

async function confirmDeposit({ userId, body }: Ctx) {
  const signature = String(body.signature);
  const week = await readWeek(Number(body.weekId));
  await confirm(signature);
  const team = await teamOf(userId);
  const member = await walletOf(userId);
  const state = await chainTeamWeek(await ensureTeam(team), week.chain_number);
  if (!state?.roster.some((m: web3.PublicKey) => m.equals(member))) {
    throw new HttpError(409, 'deposit_not_found');
  }
  const { error } = await admin()
    .from('team_deposits')
    .upsert({ season_id: week.id, team_id: team.id, user_id: userId, tx_signature: signature });
  if (error) throw error;
  return { signature };
}

/** Anyone in the app may settle a team once its rest day starts. */
async function settleOneTeam(weekId: number, teamId: string) {
  const week = await readWeek(weekId);
  const { data: team } = await admin().from('teams').select('*').eq('id', teamId).single();
  if (!team) throw new HttpError(404, 'no_team');
  const { data: done } = await admin()
    .from('team_results')
    .select('tx_signature')
    .match({ season_id: week.id, team_id: team.id })
    .maybeSingle();
  if (done) return { signature: done.tx_signature };

  const address = await ensureTeam(team as Team);
  let state = await chainTeamWeek(address, week.chain_number);
  if (!state) throw new HttpError(409, 'no_deposit');
  let signature: string | null = null;
  if (!state.settled) {
    signature = await sendOrExplain(
      teams.settleTeam({
        caller: treasury().publicKey,
        week: week.chain_number,
        season: seasonOf(week),
        team: address,
        mint: mint(),
      }),
    );
    state = (await chainTeamWeek(address, week.chain_number))!;
  }

  const users = await usersByWallet(state.roster);
  const claimable = state.roster
    .map((wallet: web3.PublicKey, i: number) => ({
      userId: users.get(wallet.toBase58()),
      amount: state!.claimable[i] / USDC,
    }))
    .filter((c: { userId?: string; amount: number }) => c.userId && c.amount > 0);
  const { error } = await admin().from('team_results').upsert(
    {
      season_id: week.id,
      team_id: team.id,
      total: state.totals.reduce((a: number, b: number) => a + b, 0),
      depositors: state.count,
      claimable,
      tx_signature: signature,
    },
    { onConflict: 'season_id,team_id' },
  );
  if (error) throw error;
  return { signature };
}

/** Settles the four-week season and records its champions. */
async function settleSeason(weekId: number) {
  const week = await readWeek(weekId);
  const first = seasonOf(week);
  let season = await chainSeason(first);
  if (!season) throw new HttpError(409, 'season_not_over');
  let signature: string | null = null;
  if (!season.settled) {
    signature = await sendOrExplain(teams.settleSeason({ caller: treasury().publicKey, season: first }));
    season = (await chainSeason(first))!;
  }
  // Champions claim with their deposit from the season's fourth week.
  const { data: last } = await admin()
    .from('season_weeks')
    .select('id')
    .eq('chain_number', first + 3)
    .single();
  const { data: all, error } = await admin().from('teams').select('id, name');
  if (error) throw error;
  for (const team of all) {
    const address = teams.teamAddress(team.name);
    if (!season.champions.some((c: web3.PublicKey) => c.equals(address))) continue;
    const row: Record<string, unknown> = { first_chain: first, team_id: team.id, season_id: last!.id };
    // Keep the first transaction when this runs again.
    if (signature) row.tx_signature = signature;
    const saved = await admin().from('season_champions').upsert(row);
    if (saved.error) throw saved.error;
  }
  return { signature, champions: season.champions.length };
}

/** Settles every entered team, then the global scoreboard, then a finished season. */
async function settleGlobal({ body }: Ctx) {
  const week = await readWeek(Number(body.weekId));
  await ensureWeek(week);
  const { data: entered, error } = await admin()
    .from('team_deposits')
    .select('team_id')
    .eq('season_id', week.id);
  if (error) throw error;
  for (const teamId of new Set(entered.map((e) => e.team_id))) await settleOneTeam(week.id, teamId);

  let state = await chainWeek(week.chain_number);
  let signature: string | null = null;
  if (!state.globalSettled) {
    signature = await sendOrExplain(
      teams.settleGlobal({
        caller: treasury().publicKey,
        week: week.chain_number,
        season: seasonOf(week),
      }),
    );
    state = await chainWeek(week.chain_number);
    await admin()
      .from('season_weeks')
      .update({ global_tx: signature, settled_at: new Date().toISOString() })
      .eq('id', week.id);
  }

  const { data: results } = await admin()
    .from('team_results')
    .select('team_id, teams(name)')
    .eq('season_id', week.id);
  for (const row of results ?? []) {
    const address = teams.teamAddress((row.teams as unknown as { name: string }).name);
    const top = state.topTeams.some((t: web3.PublicKey) => t.equals(address));
    await admin()
      .from('team_results')
      .update({ is_top: top })
      .match({ season_id: week.id, team_id: row.team_id });
  }

  // The fourth week closes the season, if the first three were all settled.
  if (week.week_no % 4 === 0 && (await chainSeason(seasonOf(week)))!.weeksSettled >= 4) {
    await settleSeason(week.id);
  }
  return { signature, topTeams: state.topTeams.length };
}

type Kind = 'team' | 'grand' | 'season';
const kindOf = (value: unknown): Kind =>
  value === 'grand' || value === 'season' ? value : 'team';

/** The claim transaction. Prizes never expire. */
async function prepareClaim({ userId, body }: Ctx) {
  const week = await readWeek(Number(body.weekId));
  const team = await depositTeam(userId, week.id);
  const address = await ensureTeam(team);
  const member = await walletOf(userId);
  const accounts = {
    member,
    week: week.chain_number,
    season: seasonOf(week),
    team: address,
    mint: mint(),
    memberToken: tokenAddress(member),
  };
  const claim = {
    team: teams.claimTeam,
    grand: teams.claimGrand,
    season: teams.claimSeason,
  }[kindOf(body.kind)];
  return await forSigning([createTokenAccount(treasury().publicKey, member), claim(accounts)]);
}

async function confirmClaim({ userId, body }: Ctx) {
  const kind = kindOf(body.kind);
  const signature = String(body.signature);
  const week = await readWeek(Number(body.weekId));
  await confirm(signature);
  const team = await depositTeam(userId, week.id);
  const member = await walletOf(userId);
  const state = await chainTeamWeek(await ensureTeam(team), week.chain_number);
  const index = state?.roster.findIndex((m: web3.PublicKey) => m.equals(member)) ?? -1;
  const bit = 1 << index;
  const taken =
    index >= 0 &&
    (kind === 'grand'
      ? (state!.grandClaimed & bit) !== 0
      : kind === 'season'
        ? (state!.seasonClaimed & bit) !== 0
        : state!.claimable[index] === 0);
  if (!taken) throw new HttpError(409, 'claim_not_found');

  let amount = 0;
  if (kind === 'grand') {
    amount = 50 / (await chainWeek(week.chain_number)).topTeams.length;
  } else if (kind === 'season') {
    amount = 100 / (await chainSeason(seasonOf(week)))!.champions.length;
  } else {
    const { data } = await admin()
      .from('team_results')
      .select('claimable')
      .match({ season_id: week.id, team_id: team.id })
      .single();
    amount = data?.claimable.find((c: { userId: string }) => c.userId === userId)?.amount ?? 0;
  }
  const { error } = await admin()
    .from('prize_claims')
    .upsert({ season_id: week.id, user_id: userId, kind, amount, tx_signature: signature });
  if (error) throw error;
  return { signature, amount };
}

/** Devnet only: tops a linked wallet up to 2 test USDC. */
async function faucet({ userId }: Ctx) {
  const owner = await walletOf(userId);
  const funder = treasury();
  const to = tokenAddress(owner);
  const balance = await connection
    .getTokenAccountBalance(to)
    .then((r) => Number(r.value.amount))
    .catch(() => 0);
  const missing = 2 * USDC - balance;
  if (missing <= 0) return { balance: balance / USDC };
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
  return { signature, balance: 2 };
}

async function startShortWeek({ db }: Ctx) {
  const { data, error } = await db.rpc('start_short_week');
  if (error) throw new HttpError(409, error.message);
  await ensureWeek(data);
  return { week: data };
}

const actions: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  prepare_deposit: prepareDeposit,
  confirm_deposit: confirmDeposit,
  settle_team: ({ body }) => settleOneTeam(Number(body.weekId), String(body.teamId)),
  settle_global: settleGlobal,
  settle_season: ({ body }) => settleSeason(Number(body.weekId)),
  prepare_claim: prepareClaim,
  confirm_claim: confirmClaim,
  faucet,
  start_short_week: startShortWeek,
};

serve(async (ctx) => {
  const action = actions[String(ctx.body.action)];
  if (!action) throw new HttpError(400, 'unknown_action');
  return await action(ctx);
});
