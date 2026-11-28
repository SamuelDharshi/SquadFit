/**
 * A whole prize week on devnet with 1-minute days: fund 20 test USDC, two players
 * finish, wait for the rest day (6 minutes), settle, claim. Prints explorer links.
 * Usage: node scripts/chain-demo.mjs
 */
import { getAccount, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { USDC, address, connection, loadKey, readConfig, send, sleep, tx, web3 } from './lib.mjs';
import { squadfit } from '../supabase/functions/_shared/program.js';

const DAY = 60;
const program = squadfit(web3);
const config = readConfig();
const admin = loadKey('deployer');
const oracle = loadKey('oracle');
const mint = new web3.PublicKey(config.mint);
const players = ['priya', 'ravi'].map((name) => ({ name, key: loadKey(`player-${name}`) }));

const chainTime = async () => connection.getBlockTime(await connection.getSlot('confirmed'));
const expectError = async (label, run, code) => {
  try {
    await run();
    throw new Error(`${label}: expected ${code}`);
  } catch (error) {
    const logs = [error.message, ...(error.logs ?? error.transactionLogs ?? [])].join('\n');
    if (!logs.includes(code)) throw error;
    console.log(`PASS ${label} rejected (${code})`);
  }
};

const number = Math.floor(Date.now() / 1000) % 1_000_000_000;
const week = program.weekAddress(admin.publicKey, number);
const startTs = (await chainTime()) - 2;
const started = await send(
  [
    program.startWeek({
      admin: admin.publicKey,
      number,
      oracle: oracle.publicKey,
      mint,
      adminToken: getAssociatedTokenAddressSync(mint, admin.publicKey),
      startTs,
      daySeconds: DAY,
      prize: 20 * USDC,
    }),
  ],
  [admin],
);
console.log('week     ', address(week.toBase58()));
console.log('funded   ', tx(started));

const complete = (player) =>
  send(
    [program.completeMilestone({ oracle: oracle.publicKey, week, player: player.publicKey, day: 0 })],
    [oracle],
  );
for (const player of players) {
  console.log(`${player.name} done`, tx(await complete(player.key)));
}
await expectError('second completion', () => complete(players[0].key), 'AlreadyCompleted');

const settle = () => send([program.settleWeek({ caller: oracle.publicKey, week })], [oracle]);
await expectError('early settle', settle, 'BeforeRestDay');

const restAt = startTs + 6 * DAY;
console.log(`waiting about ${restAt - (await chainTime())}s for the rest day...`);
while ((await chainTime()) <= restAt + 1) await sleep(10_000);
console.log('settled  ', tx(await settle()));

const state = program.decodeWeek((await connection.getAccountInfo(week)).data);
console.log('top score', state.topScore, 'winners', state.winners.map((w) => w.toBase58()));

const winner = players.find((p) => p.key.publicKey.equals(state.winners[0]));
const winnerToken = getAssociatedTokenAddressSync(mint, winner.key.publicKey);
const before = (await getAccount(connection, winnerToken)).amount;
const claimed = await send(
  [program.claimPrize({ winner: winner.key.publicKey, week, mint, winnerToken })],
  [winner.key],
);
const after = (await getAccount(connection, winnerToken)).amount;
console.log(`claimed   ${winner.name} received ${Number(after - before) / USDC} test USDC`);
console.log('claim    ', tx(claimed));
