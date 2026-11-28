/**
 * Plays the weekly cycle on devnet through the same API the app uses, with
 * 3-minute days: week 1 (deposit, race, settle, claim), then week 2 opening with
 * harder exercises. About 28 minutes. Usage: node scripts/e2e-teams.mjs
 */
import { createClient } from '../supabase/node_modules/@supabase/supabase-js/dist/index.mjs';
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { connection, loadKey, sleep, tx, web3 } from './lib.mjs';

const env = Object.fromEntries(
  readFileSync(new URL('../app/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const OWLS = ['aanya', 'dev', 'isha', 'kabir', 'nila'];
const BIRDS = ['rohan', 'sana', 'tarun', 'uma', 'vikram'];
const log = [];
const note = (line) => {
  console.log(new Date().toISOString().slice(11, 19), line);
  log.push(line);
};

async function signIn(name) {
  const db = createClient(URL_, KEY, { auth: { persistSession: false } });
  const { data, error } = await db.auth.signInWithPassword({
    email: `${name}@squadfit.test`,
    password: 'squadfit-demo',
  });
  if (error) throw new Error(`${name}: ${error.message}`);
  return { name, db, id: data.user.id, key: loadKey(`player-${name}`) };
}

async function call(p, fn, body, attempt = 0) {
  const { data, error } = await p.db.functions.invoke(fn, { body });
  if (error) {
    // The request never got an answer: try again.
    if (error.name === 'FunctionsFetchError' && attempt < 3) {
      note(`retrying ${fn} for ${p.name}`);
      await sleep(3000);
      return call(p, fn, body, attempt + 1);
    }
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(`${p.name} ${fn} ${body.action ?? ''}: ${detail?.error ?? error.message}`);
  }
  return data;
}

async function rpc(p, name, args = {}) {
  const { data, error } = await p.db.rpc(name, args);
  if (error) throw new Error(`${p.name} ${name}: ${error.message}`);
  return data;
}

async function linkWallet(p) {
  const pkcs8 = Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    Buffer.from(p.key.secretKey.slice(0, 32)),
  ]);
  const message = Buffer.from(`SquadFit: link this wallet to account ${p.id}`);
  const signature = sign(null, message, createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' }));
  await call(p, 'wallet', {
    action: 'link',
    address: p.key.publicKey.toBase58(),
    signature: signature.toString('base64'),
  });
}

/** Signs the server-built transaction with the player's key and sends it. */
async function signSend(p, base64) {
  const transaction = web3.Transaction.from(Buffer.from(base64, 'base64'));
  transaction.partialSign(p.key);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  await connection.confirmTransaction(signature, 'confirmed');
  return signature;
}

async function deposit(p) {
  await call(p, 'team', { action: 'faucet' });
  const prepared = await call(p, 'team', { action: 'prepare_deposit' });
  const signature = await signSend(p, prepared.transaction);
  await call(p, 'team', { action: 'confirm_deposit', signature, weekId: prepared.weekId });
  note(`deposit ${p.name}: ${tx(signature)}`);
}

const waitUntil = async (time) => {
  while (Date.now() < time) await sleep(Math.min(5000, time - Date.now()));
};
const dayStart = (week, day) => Date.parse(week.starts_at) + day * week.day_seconds * 1000;

async function exercises(p) {
  for (let position = 1; position <= 5; position++) {
    const started = await p.db.rpc('start_exercise', { p_position: position });
    if (started.error?.message.includes('already_done')) continue;
    if (started.error) throw new Error(`${p.name}: ${started.error.message}`);
    for (let attempt = 0; ; attempt++) {
      await sleep(3000);
      // A script has no camera: it claims the proof the app would send.
      const { error } = await p.db.rpc('finish_exercise', {
        p_position: position,
        p_proof: { source: 'camera' },
      });
      if (!error) break;
      if (!error.message.includes('too_fast') || attempt > 10) throw new Error(`${p.name}: ${error.message}`);
    }
  }
}

/** Everyone exercises together; they finish the milestone in list order. */
async function raceDay(week, day, runners) {
  await waitUntil(dayStart(week, day) + 4000);
  await Promise.all(runners.map(exercises));
  for (const p of runners) {
    const { completion } = await call(p, 'complete-milestone', {});
    note(
      `week ${week.week_no} day ${day + 1} ${p.name} #${completion.finish_rank} +${completion.points}` +
        (completion.bonus ? ` (bonus ${completion.bonus})` : ''),
    );
  }
}

async function claim(p, weekId, kind) {
  const { transaction } = await call(p, 'team', { action: 'prepare_claim', weekId, kind });
  const signature = await signSend(p, transaction);
  const done = await call(p, 'team', { action: 'confirm_claim', weekId, kind, signature });
  note(`claim ${p.name} ${kind} ${done.amount} USDC: ${tx(signature)}`);
}

/**
 * The two teams deposit side by side, members one after another. A whole round
 * has to fit inside one short day.
 */
const depositAll = () =>
  Promise.all(
    [OWLS, BIRDS].map(async (names) => {
      for (const name of names) await deposit(players[name]);
    }),
  );

const players = {};
for (const name of [...OWLS, ...BIRDS]) players[name] = await signIn(name);
const all = Object.values(players);
for (const p of all) await linkWallet(p);
note('10 wallets linked');

// RESUME=1 carries on with the short week already running.
const resume = process.env.RESUME === '1';
if (!resume) await call(all[0], 'team', { action: 'start_short_week' });
const week1 = await rpc(all[0], 'current_season_week');
note(`week ${week1.week_no} (number ${week1.chain_number}) starts ${week1.starts_at}`);
if (!resume) await depositAll();

// Night Owls: all five finish daily. Early Birds: three, so fourth and fifth fall behind.
const runners = [...OWLS, ...BIRDS.slice(0, 3)].map((n) => players[n]);
// Join the day in progress only if there is still time for it.
const now = (Date.now() - Date.parse(week1.starts_at)) / 1000 / week1.day_seconds;
const first = resume ? Math.max(0, Math.floor(now) + (now % 1 > 0.5 ? 1 : 0)) : 0;
for (let day = first; day < 6; day++) await raceDay(week1, day, runners);

await waitUntil(dayStart(week1, 6) + 8000);
const week2 = await rpc(all[0], 'next_season_week');
note(`rest day. Week ${week2.week_no} opens at ${week2.starts_at}`);
// Week 2 deposits close when it starts, so they go first.
await depositAll();
await call(all[0], 'team', { action: 'settle_global', weekId: week1.id });
note('week 1 settled, teams and global');

await claim(players.aanya, week1.id, 'team');
await claim(players.rohan, week1.id, 'team');
for (const name of OWLS) await claim(players[name], week1.id, 'grand');

await waitUntil(dayStart(week2, 0) + 4000);
const { data: monday } = await all[0].db
  .from('milestone_templates')
  .select('name')
  .match({ plan: 2, day_index: 1 })
  .order('position');
note(`week 2 Monday: ${monday.map((m) => m.name).join(', ')}`);
// Vikram finished nothing in week 1, so earns the comeback point.
await raceDay(week2, 0, [players.vikram, players.aanya]);

writeFileSync(new URL('../.jdk/e2e-teams.log', import.meta.url), log.join('\n') + '\n');
note('done');
process.exit(0);
