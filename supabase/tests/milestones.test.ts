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

const complete = (user: string) =>
  as<{ finish_rank: number; points: number }>(null, 'select * from record_completion($1)', [user]);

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

  it('needs all five before it counts', async () => {
    await doExercises(users[6], 4);
    await expect(complete(users[6])).rejects.toThrow('exercises_unfinished');
  });

  it('gives 5,4,3,2,1 in finish order and 0 to the sixth', async () => {
    const results = [];
    for (const user of users.slice(0, 6)) {
      await doExercises(user);
      results.push((await complete(user))[0]);
    }
    expect(results.map((r) => [r.finish_rank, r.points])).toEqual([
      [1, 5],
      [2, 4],
      [3, 3],
      [4, 2],
      [5, 1],
      [6, 0],
    ]);
  });

  it('rejects a second completion the same day', async () => {
    await expect(complete(users[0])).rejects.toThrow('already_completed');
  });

  it('does not let a signed-in user rank themselves or write scores', async () => {
    await expect(as(users[1], 'select record_completion($1)', [users[1]])).rejects.toThrow(
      'permission denied',
    );
    await as(users[1], 'update player_week_scores set total = 999');
    const [row] = await as<{ total: number }>(users[1], 'select total from player_week_scores');
    expect(row.total).toBe(4);
  });

  it('refuses to settle before the rest day', async () => {
    await jumpToDay(5);
    await expect(as(users[0], 'select settle_season_week($1)', [weekId])).rejects.toThrow(
      'before_rest_day',
    );
  });

  it('splits the prize equally on a tie, once', async () => {
    // Second day: user 1 finishes first (5) and user 0 second (4): both reach 9.
    await jumpToDay(1);
    for (const user of [users[1], users[0]]) {
      await doExercises(user);
      await complete(user);
    }
    await jumpToDay(6);
    await expect(complete(users[2])).rejects.toThrow('rest_day');
    const settle = () =>
      as<{ user_id: string; amount: string }>(
        users[3],
        'select * from settle_season_week($1) order by user_id',
        [weekId],
      );
    const winners = await settle();
    expect(winners.map((w) => [w.user_id, Number(w.amount)])).toEqual([
      [users[0], 10],
      [users[1], 10],
    ]);
    expect(await settle()).toEqual(winners);
  });

  it('lets only a winner claim, once', async () => {
    await expect(as(users[3], 'select claim_prize($1)', [weekId])).rejects.toThrow(
      'nothing_to_claim',
    );
    await as(users[0], 'select claim_prize($1)', [weekId]);
    await expect(as(users[0], 'select claim_prize($1)', [weekId])).rejects.toThrow(
      'nothing_to_claim',
    );
  });

  it('shows names and points on the boards', async () => {
    const rows = await as<{ display_name: string; points: number; wins: number }>(
      users[4],
      'select * from board_all_time()',
    );
    expect(rows.slice(0, 3).map((r) => [r.display_name, r.points, r.wins])).toEqual([
      ['P0', 9, 1],
      ['P1', 9, 1],
      ['P2', 3, 0],
    ]);
  });
});
