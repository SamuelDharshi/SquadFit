/** Daily milestone rules, run against the real migrations in an in-process Postgres. */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SUPABASE_STUB } from './stub';

const root = fileURLToPath(new URL('..', import.meta.url));
const users = Array.from({ length: 7 }, (_, i) => `77777777-7777-4777-8777-77777777777${i}`);

let db: PGlite;
let weekId: number;

async function as<T>(userId: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  const role = userId ? 'authenticated' : 'service_role';
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [role]);
  await db.exec(`set role ${role}`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}

/** Moves the demo week so that "now" is in the given day. */
const jumpToDay = (day: number) =>
  db.query(
    `update season_weeks set starts_at = clock_timestamp() - make_interval(secs => $1 * day_seconds + 5)
     where id = $2`,
    [day, weekId],
  );

/** Does all five exercises, back-dating each start instead of waiting. */
async function doExercises(user: string, count = 5) {
  for (let position = 1; position <= count; position++) {
    await as(user, 'select start_exercise($1)', [position]);
    await db.query(
      `update exercise_progress set started_at = started_at - interval '1 hour'
       where user_id = $1 and completed_at is null`,
      [user],
    );
    await as(user, 'select finish_exercise($1)', [position]);
  }
}

const ready = (user: string) =>
  as<{ week_id: number; day: number }>(null, 'select * from ready_to_complete($1)', [user]);

const record = (user: string, rank: number, points: number, tx: string) =>
  as(null, 'select record_chain_completion($1, $2, 0, $3, $4, $5)', [user, weekId, rank, points, tx]);

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(root + 'migrations').sort()) {
    await db.exec(readFileSync(root + `migrations/${file}`, 'utf8'));
  }
  for (const [i, id] of users.entries()) {
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await db.query('insert into profiles (id, display_name) values ($1, $2)', [id, `P${i}`]);
  }
  await db.exec('update app_settings set demo_mode = true');
  const [week] = await as<{ id: number }>(users[0], 'select * from start_demo_week(600, 0.05)');
  weekId = week.id;
}, 60_000);

describe('daily milestones', () => {
  it('has five exercises for each of six days', async () => {
    const rows = await as<{ n: number }>(
      users[0],
      'select count(*)::int as n from milestone_templates group by day_index',
    );
    expect(rows.map((r) => r.n)).toEqual([5, 5, 5, 5, 5, 5]);
  });

  it('rejects finishing too fast, unstarted, or stacked timers', async () => {
    await expect(as(users[0], 'select finish_exercise(1)')).rejects.toThrow('not_started');
    await as(users[0], 'select start_exercise(1)');
    await expect(as(users[0], 'select finish_exercise(1)')).rejects.toThrow('too_fast');
    await as(users[0], 'select start_exercise(2)');
    await expect(as(users[0], 'select finish_exercise(1)')).rejects.toThrow('not_started');
  });

  it('is only ready for the chain after all five', async () => {
    await doExercises(users[6], 4);
    await expect(ready(users[6])).rejects.toThrow('exercises_unfinished');
    await doExercises(users[0]);
    expect(await ready(users[0])).toEqual([{ week_id: weekId, day: 0 }]);
  });

  it('mirrors what the program decided, once', async () => {
    await record(users[0], 1, 5, 'tx-a');
    await expect(record(users[0], 1, 5, 'tx-a')).rejects.toThrow('already_completed');
    await expect(ready(users[0])).rejects.toThrow('already_completed');
    await record(users[1], 2, 4, 'tx-b');
    const rows = await as<{ display_name: string; points: number; tx_signature: string }>(
      users[2],
      'select * from board_week($1)',
      [weekId],
    );
    expect(rows.map((r) => [r.display_name, r.points, r.tx_signature])).toEqual([
      ['P0', 5, 'tx-a'],
      ['P1', 4, 'tx-b'],
    ]);
  });

  it('does not let a signed-in user write results or attach a wallet', async () => {
    await expect(
      as(users[1], `select record_chain_completion($1, $2, 1, 1, 5, 'forged')`, [users[1], weekId]),
    ).rejects.toThrow('permission denied');
    await expect(
      as(users[1], `select record_chain_settlement($1, '[]', 'forged')`, [weekId]),
    ).rejects.toThrow('permission denied');
    await expect(
      as(users[1], `update profiles set wallet_address = 'someone-elses' where id = $1`, [users[1]]),
    ).rejects.toThrow('wallet_is_server_managed');
    await as(users[1], 'update player_week_scores set total = 999');
    const [row] = await as<{ total: number }>(users[1], 'select total from player_week_scores');
    expect(row.total).toBe(4);
  });

  it('records winners by their wallet', async () => {
    await as(null, `update profiles set wallet_address = 'WalletP0' where id = $1`, [users[0]]);
    await as(null, `select record_chain_settlement($1, '[{"wallet":"WalletP0","amount":20}]', 'tx-s')`, [
      weekId,
    ]);
    const winners = await as<{ display_name: string; amount: string }>(
      users[3],
      'select * from season_winner_names($1)',
      [weekId],
    );
    expect(winners.map((w) => [w.display_name, Number(w.amount)])).toEqual([['P0', 20]]);
  });

  it('is not available on the rest day', async () => {
    await jumpToDay(6);
    await expect(ready(users[2])).rejects.toThrow('rest_day');
    await expect(as(users[2], 'select start_exercise(1)')).rejects.toThrow('rest_day');
  });

  it('returns to the normal week an hour after a demo week ends', async () => {
    const current = async () =>
      (await as<{ id: number; effort_scale: string }>(users[0], 'select * from current_season_week()'))[0];
    expect((await current()).id).toBe(weekId);
    await db.query(
      `update season_weeks set starts_at = clock_timestamp() - make_interval(secs => 6 * day_seconds + 3700)
       where id = $1`,
      [weekId],
    );
    const real = await current();
    expect(Number(real.effort_scale)).toBe(1);
    expect((await current()).id).toBe(real.id);
  });
});
