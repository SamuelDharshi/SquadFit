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
import { settle } from '../functions/_shared/settlement';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(root + path, 'utf8');

const SQUAD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRIYA = '11111111-1111-4111-8111-111111111111';
const RAVI = '22222222-2222-4222-8222-222222222222';
const ARJUN = '33333333-3333-4333-8333-333333333333';
const OUTSIDER = '99999999-9999-4999-8999-999999999999';

const SUPABASE_STUB = `
  create extension if not exists pgcrypto;
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text,
    encrypted_password text, email_confirmed_at timestamptz,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz, confirmation_token text,
    recovery_token text, email_change text, email_change_token_new text);
  create table auth.identities (
    id uuid, user_id uuid, provider_id text, identity_data jsonb, provider text,
    last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
  grant usage on schema auth to authenticated, service_role;
`;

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
  await db.exec(read('seed.sql'));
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
    await as(RAVI, `update pledges set status = 'returned', payout = 999`);
    expect(await as(RAVI, `select * from pledges where status <> 'locked'`)).toHaveLength(0);
    await expect(
      as(RAVI, `insert into streaks values ($1, 50, 50, 50)`, [RAVI]),
    ).rejects.toThrow('row-level security');
    await expect(as(RAVI, `select apply_settlement($1, 1, '{}')`, [SQUAD])).rejects.toThrow(
      'permission denied',
    );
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

  it('rejects a vouch after the deadline', async () => {
    await expect(as(RAVI, 'select place_vouch($1, $2, 1)', [SQUAD, ARJUN])).rejects.toThrow(
      'after_deadline',
    );
  });

  it('applies once and is idempotent', async () => {
    const pledges = await as<{ id: string; userId: string; amount: number }>(
      null,
      'select id, user_id as "userId", amount::float8 as amount from pledges',
    );
    const vouches = await as<{ id: string; voucherId: string; memberId: string; amount: number }>(
      null,
      'select id, voucher_id as "voucherId", member_id as "memberId", amount::float8 as amount from vouches',
    );
    const rows = await as<Progress>(null, 'select * from weekly_progress($1)', [SQUAD]);
    const result = settle({
      goalTarget: 50000,
      pledges,
      vouches,
      progress: Object.fromEntries(rows.map((r) => [r.user_id, Number(r.total)])),
    });
    expect(result.pool).toBe(2.5);

    const apply = () =>
      as(null, 'select apply_settlement($1, 1, $2::jsonb) as r', [SQUAD, JSON.stringify(result)]);
    const first = await apply();
    const second = await apply();
    expect(second).toEqual(first);

    expect(await as(PRIYA, 'select current_week from squads')).toEqual([{ current_week: 2 }]);
    const streaks = await as<{ user_id: string; current_streak: number }>(
      PRIYA,
      'select user_id, current_streak from streaks order by user_id',
    );
    expect(streaks.map((s) => s.current_streak)).toEqual([1, 0, 1, 1]);
  });

  it('rejects a reciprocal vouch and a self vouch in the new week', async () => {
    await as(PRIYA, 'select place_pledge($1)', [SQUAD]);
    await as(RAVI, 'select place_pledge($1)', [SQUAD]);
    await expect(as(RAVI, 'select place_pledge($1)', [SQUAD])).rejects.toThrow('already_pledged');
    await as(PRIYA, 'select place_vouch($1, $2, 1)', [SQUAD, RAVI]);
    await expect(as(RAVI, 'select place_vouch($1, $2, 1)', [SQUAD, PRIYA])).rejects.toThrow(
      'reciprocal',
    );
    await expect(as(RAVI, 'select place_vouch($1, $2, 1)', [SQUAD, RAVI])).rejects.toThrow(
      'self_vouch',
    );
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
