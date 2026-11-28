/**
 * Runs the real migrations and seed in an in-process Postgres (PGlite) with a
 * minimal stand-in for Supabase's `auth` schema, then checks RLS and the RPCs.
 * It does not replace testing against a real Supabase stack.
 */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SUPABASE_STUB } from './stub';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(root + path, 'utf8');

const SQUAD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRIYA = '11111111-1111-4111-8111-111111111111';
const RAVI = '22222222-2222-4222-8222-222222222222';
const ARJUN = '33333333-3333-4333-8333-333333333333';
const OUTSIDER = '99999999-9999-4999-8999-999999999999';


let db: PGlite;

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

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(root + 'migrations').sort()) {
    await db.exec(read(`migrations/${file}`));
  }
  await db.exec(read('tests/squads-seed.sql'));
}, 60_000);

describe('row level security', () => {
  it('shows squad data to members only', async () => {
    expect(await as(PRIYA, 'select * from squads')).toHaveLength(1);
    expect(await as(OUTSIDER, 'select * from squads')).toHaveLength(0);
    expect(await as(OUTSIDER, 'select * from pledges')).toHaveLength(0);
    await expect(as(OUTSIDER, 'select * from weekly_progress($1)', [SQUAD])).rejects.toThrow(
      'not_a_member',
    );
  });

  it('keeps profiles and daily activity private', async () => {
    expect(await as(PRIYA, 'select * from profiles')).toHaveLength(1);
    expect(await as(PRIYA, 'select distinct user_id from daily_activity')).toEqual([
      { user_id: PRIYA },
    ]);
  });

  it('blocks direct writes to pledges, vouches, streaks and settlement', async () => {
    await expect(
      as(RAVI, `insert into pledges (squad_id, user_id, week, amount) values ($1, $2, 9, 1)`, [
        SQUAD,
        RAVI,
      ]),
    ).rejects.toThrow('row-level security');
    await expect(
      as(RAVI, `insert into streaks values ($1, 50, 50, 50)`, [RAVI]),
    ).rejects.toThrow('row-level security');
    await expect(
      as(RAVI, `select record_squad_settlement($1, 1, '{}', 'x', 2, now(), '[]')`, [SQUAD]),
    ).rejects.toThrow('permission denied');
  });

  it('rejects over-cap steps even on a direct write', async () => {
    await expect(
      as(RAVI, `insert into daily_activity values ($1, '2020-01-01', 40001, 0, 'manual')`, [RAVI]),
    ).rejects.toThrow('check');
  });
});

describe('seeded week and settlement', () => {
  type Progress = { user_id: string; display_name: string; total: string };

  it('totals the week: only Ravi is short', async () => {
    const rows = await as<Progress>(PRIYA, 'select * from weekly_progress($1)', [SQUAD]);
    expect(rows.map((r) => [r.display_name, Number(r.total)])).toEqual([
      ['Arjun', 61000],
      ['Meera', 54000],
      ['Priya', 52000],
      ['Ravi', 42000],
    ]);
  });

  it('stores a settlement from the chain once, with streaks', async () => {
    const result = {
      pool: 2,
      pledges: [{ userId: RAVI, hit: false, status: 'forfeited', payout: 0 }],
      vouches: [],
    };
    await as(
      null,
      `insert into pledges (squad_id, user_id, week, amount) values ($1, $2, 1, 2)`,
      [SQUAD, RAVI],
    );
    const record = () =>
      as(null, `select record_squad_settlement($1, 1, $2::jsonb, 'tx-s', 2, now(), $3::jsonb)`, [
        SQUAD,
        JSON.stringify(result),
        JSON.stringify([{ userId: RAVI, current: 0, best: 3, completed: 3 }]),
      ]);
    await record();
    await record();
    expect(await as(PRIYA, 'select current_week from squads')).toEqual([{ current_week: 2 }]);
    expect(await as(PRIYA, 'select p.status, s.tx_signature from pledges p, settlements s')).toEqual([
      { status: 'forfeited', tx_signature: 'tx-s' },
    ]);
    expect(await as(PRIYA, 'select best_streak from streaks where user_id = $1', [RAVI])).toEqual([
      { best_streak: 3 },
    ]);
  });

  it('refuses a squad pledge outside 1 to 10', async () => {
    await expect(
      as(PRIYA, `select create_squad('Rich', 'steps', 100, 11)`),
    ).rejects.toThrow('squads_pledge_range');
  });

  it('caps a squad at 8 members', async () => {
    const ids = Array.from({ length: 5 }, (_, i) => `55555555-5555-4555-8555-55555555555${i}`);
    for (const id of ids) {
      await db.query('insert into auth.users (id) values ($1)', [id]);
      await db.query('insert into profiles (id, display_name) values ($1, $2)', [id, 'Extra']);
    }
    for (const id of ids.slice(0, 4)) await as(id, `select join_squad('hostelb')`);
    await expect(as(ids[4], `select join_squad('hostelb')`)).rejects.toThrow('squad_full');
  });
});
