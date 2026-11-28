/**
 * Server helpers for the teams program. The treasury key is the program admin:
 * it opens weeks and teams, co-signs membership and pays fees.
 */
import { connection, mint, oracle, send, treasury, web3 } from './chain.ts';
import { HttpError, admin } from './http.ts';
import { teamsProgram } from './teams-program.js';

export const teams = teamsProgram(web3);

export interface Week {
  id: number;
  week_no: number;
  chain_number: number;
  starts_at: string;
  day_seconds: number;
  effort_scale: number;
  chain_address: string | null;
}

export interface Team {
  id: string;
  name: string;
  chain_address: string | null;
}

/** Chain number of the first week of this week's four-week season. */
export const seasonOf = (week: Week) => week.chain_number - ((week.week_no - 1) % 4);

const exists = async (address: web3.PublicKey) => !!(await connection.getAccountInfo(address));

async function rpcWeek(name: 'current_season_week' | 'next_season_week'): Promise<Week | null> {
  const { data, error } = await admin().rpc(name);
  if (error) throw error;
  return data?.id ? data : null;
}
export const currentWeek = async () => (await rpcWeek('current_season_week'))!;
/** The week still taking deposits, if any. */
export const nextWeek = () => rpcWeek('next_season_week');

export async function readWeek(id: number): Promise<Week> {
  const { data, error } = await admin().from('season_weeks').select('*').eq('id', id).single();
  if (error || !data.chain_number) throw new HttpError(404, 'unknown_week');
  return data;
}

/**
 * Makes sure the week exists in the program. Week 1 of a run is opened by the
 * admin; every later one with the permissionless start_week.
 */
export async function ensureWeek(week: Week): Promise<web3.PublicKey> {
  if (!(await exists(teams.programId))) throw new HttpError(503, 'program_not_deployed');
  const address = teams.weekAddress(week.chain_number);
  if (!(await exists(address))) {
    if (week.week_no > 1) {
      const { data: previous } = await admin()
        .from('season_weeks')
        .select('*')
        .eq('chain_number', week.chain_number - 1)
        .single();
      await ensureWeek(previous as Week);
      try {
        await send(
          [teams.startWeek({ caller: treasury().publicKey, previous: week.chain_number - 1 })],
          [treasury()],
        );
      } catch (error) {
        if (String((error as Error).message).includes('BeforeRestDay')) {
          throw new HttpError(409, 'chain_clock_behind');
        }
        if (!(await exists(address))) throw error;
      }
    } else {
      await send(
        [
          teams.startFirstWeek({
            admin: treasury().publicKey,
            number: week.chain_number,
            startTs: Math.floor(Date.parse(week.starts_at) / 1000),
            daySeconds: week.day_seconds,
          }),
        ],
        [treasury()],
      );
    }
  }
  if (week.chain_address !== address.toBase58()) {
    // The program's start time is the one that counts.
    const state = await chainWeek(week.chain_number);
    await admin()
      .from('season_weeks')
      .update({
        chain_address: address.toBase58(),
        starts_at: new Date(state.startTs * 1000).toISOString(),
      })
      .eq('id', week.id);
  }
  return address;
}

export async function ensureTeam(team: Team): Promise<web3.PublicKey> {
  const address = teams.teamAddress(team.name);
  if (!(await exists(address))) {
    await send([teams.createTeam({ admin: treasury().publicKey, name: team.name })], [treasury()]);
  }
  if (team.chain_address !== address.toBase58()) {
    await admin().from('teams').update({ chain_address: address.toBase58() }).eq('id', team.id);
  }
  return address;
}

/** Frees program places held by people who have left the team. */
export async function removeLeavers(team: Team, address: web3.PublicKey) {
  const { data, error } = await admin()
    .from('team_members')
    .select('profiles(wallet_address)')
    .eq('team_id', team.id);
  if (error) throw error;
  const staying = new Set(
    data.map((m) => (m.profiles as unknown as { wallet_address: string | null }).wallet_address),
  );
  const gone = (await chainMembers(address)).filter((m) => !staying.has(m.toBase58()));
  if (!gone.length) return;
  const payer = treasury().publicKey;
  await send(
    gone.map((member) => teams.leaveTeam({ member, admin: payer, team: address })),
    [treasury()],
  ).catch((e) => console.error('leave_team', e.message));
}

export async function teamOf(userId: string): Promise<Team> {
  const { data } = await admin()
    .from('team_members')
    .select('teams(id, name, chain_address)')
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) throw new HttpError(409, 'no_team');
  return data.teams as unknown as Team;
}

/** The team the user paid into for that week, even if they have since left it. */
export async function depositTeam(userId: string, weekId: number): Promise<Team> {
  const { data } = await admin()
    .from('team_deposits')
    .select('teams(id, name, chain_address)')
    .match({ user_id: userId, season_id: weekId })
    .maybeSingle();
  if (!data) throw new HttpError(409, 'no_deposit');
  return data.teams as unknown as Team;
}

export const chainMembers = async (team: web3.PublicKey): Promise<web3.PublicKey[]> =>
  teams.decodeTeam((await connection.getAccountInfo(team))!.data).members;

export async function chainTeamWeek(team: web3.PublicKey, week: number) {
  const info = await connection.getAccountInfo(teams.teamWeekAddress(team, week));
  return info ? teams.decodeTeamWeek(info.data) : null;
}

export async function chainWeek(number: number) {
  return teams.decodeWeek((await connection.getAccountInfo(teams.weekAddress(number)))!.data);
}

export async function chainSeason(first: number) {
  const info = await connection.getAccountInfo(teams.seasonAddress(first));
  return info ? teams.decodeSeason(info.data) : null;
}

/** wallet -> user id */
export async function usersByWallet(wallets: web3.PublicKey[]): Promise<Map<string, string>> {
  const { data, error } = await admin()
    .from('profiles')
    .select('id, wallet_address')
    .in('wallet_address', wallets.map((w) => w.toBase58()));
  if (error) throw error;
  return new Map(data.map((p) => [p.wallet_address, p.id]));
}

export { mint, oracle, treasury };
