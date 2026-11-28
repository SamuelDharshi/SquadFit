/** Team rules and the weekly cycle, run against the real migrations in an in-process Postgres. */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SUPABASE_STUB } from './stub';

const root = fileURLToPath(new URL('..', import.meta.url));
const users = Array.from({ length: 10 }, (_, i) => `88888888-8888-4888-8888-88888888888${i}`);

let db: PGlite;

interface Week {
  id: number;
  week_no: number;
  chain_number: number;
  starts_at: Date;
}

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

const current = async () => (await as<Week>(users[0], 'select * from current_season_week()'))[0];
const next = async () => (await as<Week>(users[0], 'select * from next_season_week()'))[0];

/** Moves a week so that "now" is in the given day. */
const jumpToDay = (week: Week, day: number) =>
  db.query(
    `update season_weeks set starts_at = clock_timestamp() - make_interval(secs => $1 * day_seconds + 5)
     where id = $2`,
    [day, week.id],
  );

async function doExercises(user: string) {
  for (let position = 1; position <= 5; position++) {
    await as(user, 'select start_exercise($1)', [position]);
    await db.query(
      `update exercise_progress set started_at = started_at - interval '1 hour'
       where user_id = $1 and completed_at is null`,
      [user],
    );
    await as(user, `select finish_exercise($1, '{"source":"camera"}')`, [position]);
  }
}

const ready = (user: string) =>
  as<{ week_id: number; day: number }>(null, 'select * from ready_to_complete($1)', [user]);

const deposit = (week: Week, team: string, user: string) =>
  db.query('insert into team_deposits (season_id, team_id, user_id) values ($1, $2, $3)', [
    week.id,
    team,
    user,
  ]);

let teamId: string;
let week1: Week;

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
}, 60_000);

describe('the schedule', () => {
  it('has four weeks of five exercises a day', async () => {
    const rows = await as<{ plan: number; n: number }>(
      users[0],
      'select plan, count(*)::int as n from milestone_templates group by plan order by plan',
    );
    expect(rows).toEqual([1, 2, 3, 4].map((plan) => ({ plan, n: 30 })));
  });

  it('gets harder and changes every week', async () => {
    const monday = await as<{ plan: number; names: string }>(
      users[0],
      `select plan, string_agg(name, ', ' order by position) as names
       from milestone_templates where day_index = 1 group by plan order by plan`,
    );
    expect(monday[0].names).toMatch(/^15 push-ups, 20 squats/);
    expect(monday[1].names).toMatch(/^17 push-ups, 22 squats/);
    expect(monday[2].names).toMatch(/^18 push-ups, 24 squats/);
    expect(monday[3].names).toMatch(/^20 push-ups, 26 squats, Jog 8 min/);
    expect(new Set(monday.map((m) => m.names)).size).toBe(4);
  });
});

describe('teams', () => {
  it('needs a unique name and holds at most eight', async () => {
    const [team] = await as<{ id: string; invite_code: string }>(
      users[0],
      "select * from create_team('Night Owls')",
    );
    teamId = team.id;
    await expect(as(users[9], "select create_team('night owls ')")).rejects.toThrow('name_taken');
    for (const user of users.slice(1, 8)) await as(user, 'select join_team($1)', [team.invite_code]);
    await expect(as(users[8], "select join_team('Night Owls')")).rejects.toThrow('team_full');
  });
});

describe('the weekly cycle', () => {
  it('opens week 1 with time to deposit', async () => {
    await as(users[0], 'select start_short_week()');
    week1 = await current();
    expect(week1.week_no).toBe(1);
    expect((await next()).id).toBe(week1.id);
    await expect(as(users[0], 'select start_exercise(1)')).rejects.toThrow('week_not_started');
  });

  it('needs five deposits before anyone can score', async () => {
    for (const user of users.slice(0, 4)) await deposit(week1, teamId, user);
    await jumpToDay(week1, 0);
    await doExercises(users[0]);
    await expect(ready(users[0])).rejects.toThrow('team_too_small');
    await deposit(week1, teamId, users[4]);
    expect(await ready(users[0])).toEqual([{ week_id: week1.id, day: 0 }]);
    await expect(ready(users[5])).rejects.toThrow('no_deposit');
  });

  it('keeps the team closed while it is racing', async () => {
    await expect(as(users[7], 'select leave_team()')).rejects.toThrow('mid_week');
  });

  it('opens week 2 on the rest day, one number up', async () => {
    await jumpToDay(week1, 6);
    expect((await current()).id).toBe(week1.id);
    const week2 = await next();
    expect([week2.week_no, week2.chain_number]).toEqual([2, week1.chain_number + 1]);
    // Asking again does not open another.
    expect((await next()).id).toBe(week2.id);
    // Between weeks people may come and go.
    await as(users[7], 'select leave_team()');
    await as(users[8], "select join_team('Night Owls')");
  });

  it("uses week 2's harder exercises once it starts", async () => {
    const week2 = await next();
    await jumpToDay(week2, 1);
    expect((await current()).week_no).toBe(2);
    await as(users[0], 'select start_exercise(1)');
    // 17 push-ups at 2% effort is still one rep, so two seconds.
    await db.query(`update exercise_progress set started_at = started_at - interval '3 seconds'`);
    await expect(as(users[0], 'select finish_exercise(1)')).rejects.toThrow('camera_required');
    await as(users[0], `select finish_exercise(1, '{"source":"camera"}')`);
  });
});
