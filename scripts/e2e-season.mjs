/**
 * Plays a whole four-week season on devnet with 3-minute days, then pays the
 * champion and mints a badge. About 85 minutes. Run after setup-teams.mjs.
 * Usage: node scripts/e2e-season.mjs
 */
import { createClient } from '../supabase/node_modules/@supabase/supabase-js/dist/index.mjs';
import { createPrivateKey, sign } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { connection, loadKey, sleep, tx, web3 } from './lib.mjs';

const env = Object.fromEntries(
  readFileSync(new URL('../app/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const OWLS = ['aanya', 'dev', 'isha', 'kabir', 'nila'];
const BIRDS = ['rohan', 'sana', 'tarun', 'uma', 'vikram'];
const LOG = new URL('../.jdk/e2e-season.log', import.meta.url);
writeFileSync(LOG, '');
const note = (line) => {
  const text = `${new Date().toISOString().slice(11, 19)} ${line}`;
  console.log(text);
  appendFileSync(LOG, `${text}\n`);
};

/** Retries network failures and public-RPC rate limits. */
async function retry(label, action) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const passing = /fetch|429|Too Many|solana_failed|chain_clock_behind|internal_error/i.test(error.message);
      if (!passing || attempt >= 4) throw new Error(`${label}: ${error.message}`);
      note(`retrying ${label}`);
      await sleep(5000);
    }
  }
}

async function signIn(name) {
  const db = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.auth.signInWithPassword({
    email: `${name}@squadfit.test`,
    password: 'squadfit-demo',
  });
  if (error) throw new Error(`${name}: ${error.message}`);
  return { name, db, id: data.user.id, key: loadKey(`player-${name}`) };
}

const call = (p, fn, body) =>
  retry(`${p.name} ${fn} ${body.action ?? ''}`, async () => {
    const { data, error } = await p.db.functions.invoke(fn, { body });
    if (!error) return data;
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  });

async function rpc(p, name, args = {}) {
  const { data, error } = await p.db.rpc(name, args);
  if (error) throw new Error(`${p.name} ${name}: ${error.message}`);
  return data;
}

async function signSend(p, base64) {
  const transaction = web3.Transaction.from(Buffer.from(base64, 'base64'));
  transaction.partialSign(p.key);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  await retry('confirm', () => connection.confirmTransaction(signature, 'confirmed'));
  return signature;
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

async function deposit(p) {
  await call(p, 'team', { action: 'faucet' });
  const prepared = await call(p, 'team', { action: 'prepare_deposit' });
  const signature = await signSend(p, prepared.transaction);
  await call(p, 'team', { action: 'confirm_deposit', signature, weekId: prepared.weekId });
}

const players = {};
for (const name of [...OWLS, ...BIRDS]) players[name] = await signIn(name);
const all = Object.values(players);
for (const p of all) await linkWallet(p);

const depositAll = async () => {
  await Promise.all(
    [OWLS, BIRDS].map(async (names) => {
      for (const name of names) await deposit(players[name]);
    }),
  );
  note('all ten deposited');
};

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

await call(all[0], 'team', { action: 'start_short_week' });
let week = await rpc(all[0], 'current_season_week');
note(`season starts with week number ${week.chain_number} at ${week.starts_at}`);
await depositAll();

// One day of racing each week is enough to decide it: Night Owls outscore.
const runners = [...OWLS, 'rohan'].map((n) => players[n]);
for (let number = 1; number <= 4; number++) {
  await waitUntil(dayStart(week, 0) + 4000);
  await Promise.all(runners.map(exercises));
  for (const p of runners) await call(p, 'complete-milestone', {});
  note(`week ${week.week_no}: ${runners.length} finished day 1`);

  await waitUntil(dayStart(week, 6) + 8000);
  const next = await rpc(all[0], 'next_season_week');
  // Deposits for the next week close when it starts, so they go first.
  if (number < 4) await depositAll();
  await call(all[0], 'team', { action: 'settle_global', weekId: week.id });
  note(`week ${week.week_no} settled`);
  if (number < 4) week = next;
}

const done = await call(all[0], 'team', { action: 'settle_season', weekId: week.id });
note(`season settled, ${done.champions} champion team${done.signature ? `: ${tx(done.signature)}` : ''}`);

for (const name of OWLS) {
  const p = players[name];
  const { transaction } = await call(p, 'team', { action: 'prepare_claim', weekId: week.id, kind: 'season' });
  const signature = await signSend(p, transaction);
  const claim = await call(p, 'team', { action: 'confirm_claim', weekId: week.id, kind: 'season', signature });
  note(`claim ${name} season ${claim.amount} USDC: ${tx(signature)}`);
}

const badge = await call(players.aanya, 'badge', { weekId: week.id });
note(`badge for aanya: ${tx(badge.signature)}`);
note('done');
process.exit(0);
