/** Teams, the weekly race inside them, and the global team scoreboard. */
import { useEffect } from 'react';

import { signAndSubmit } from './onchain';
import { callFunction, supabase } from './supabase';

export const STAKE = 2;
export const BONUS = 20;
export const GRAND = 50;
export const SEASON_PRIZE = 100;

export type ExerciseKind = 'run' | 'hold' | 'reps';

export interface Exercise {
  day_index: number;
  position: number;
  theme: string;
  name: string;
  kind: ExerciseKind;
  target_reps: number | null;
  target_seconds: number | null;
  target_meters: number | null;
}

export interface Week {
  id: number;
  week_no: number;
  chain_number: number;
  starts_at: string;
  day_seconds: number;
  effort_scale: number;
  global_tx: string | null;
  settled_at: string | null;
}

export interface Team {
  id: string;
  name: string;
  invite_code: string;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

/** Negative before the week starts, 0..5 are race days, 6+ is rest. */
export const dayIndex = (w: Week, now = Date.now()) =>
  Math.floor((now - Date.parse(w.starts_at)) / 1000 / w.day_seconds);

export const secondsToNextDay = (w: Week, now = Date.now()) => {
  const elapsed = (now - Date.parse(w.starts_at)) / 1000;
  return Math.max(0, Math.ceil((dayIndex(w, now) + 1) * w.day_seconds - elapsed));
};

export const secondsUntil = (iso: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));

export const isShortWeek = (w: Week) => Number(w.effort_scale) < 1;

/** 1 to 4: which week of the season, and which schedule. */
export const weekOfSeason = (w: Week) => ((w.week_no - 1) % 4) + 1;
export const seasonNumber = (w: Week) => Math.floor((w.week_no - 1) / 4) + 1;
export const difficulty = (w: Week) =>
  ['Base week', '10% harder', '20% harder', 'Challenge week'][weekOfSeason(w) - 1];

export const clock = (seconds: number) =>
  seconds >= 86400
    ? `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`
    : seconds >= 3600
      ? `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** What the player has to do. Mirrors required_seconds() in the database. */
export function targetFor(exercise: Exercise, week: Week) {
  const scale = Number(week.effort_scale);
  if (exercise.kind === 'reps') {
    const reps = Math.max(1, Math.ceil(exercise.target_reps! * scale));
    return { mode: 'reps' as const, reps, minSeconds: reps * 2 };
  }
  if (exercise.kind === 'hold') {
    return { mode: 'timer' as const, seconds: Math.max(3, Math.ceil(exercise.target_seconds! * scale)) };
  }
  if (scale < 1) {
    const full = exercise.target_seconds ?? exercise.target_meters! * 0.36;
    return { mode: 'timer' as const, seconds: Math.max(3, Math.ceil(full * scale)) };
  }
  return { mode: 'health' as const, meters: exercise.target_meters, seconds: exercise.target_seconds };
}

function unwrap<T>({ data, error }: { data: unknown; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}
const rpc = async <T>(name: string, args: Record<string, unknown> = {}) =>
  unwrap<T>(await supabase.rpc(name, args));

export const currentWeek = () => rpc<Week>('current_season_week');
/** The week still taking deposits, if any. */
export const nextWeek = async () => {
  const week = await rpc<Week | null>('next_season_week');
  return week?.id ? week : null;
};
export const createTeam = (name: string) => rpc<Team>('create_team', { p_name: name });
export const joinTeam = (codeOrName: string) =>
  rpc<Team>('join_team', { p_code_or_name: codeOrName });
export const leaveTeam = () => rpc<null>('leave_team');

export async function myTeam(userId: string): Promise<Team | null> {
  const row = unwrap<{ teams: Team } | null>(
    await supabase
      .from('team_members')
      .select('teams(id, name, invite_code)')
      .eq('user_id', userId)
      .maybeSingle(),
  );
  return row?.teams ?? null;
}

export interface Member {
  user_id: string;
  display_name: string;
  /** Deposited for the week on screen. */
  deposited: boolean;
  points: number;
  finishedToday: boolean;
}

export interface TeamView {
  week: Week;
  /** Open for deposits; may be the week on screen if it has not started. */
  upcoming: Week | null;
  team: Team | null;
  members: Member[];
  pot: number;
  depositors: number;
  /** My deposit for the upcoming week. */
  upcomingDeposit: { tx_signature: string | null } | null;
  upcomingPaid: number;
}

export async function loadTeam(userId: string): Promise<TeamView> {
  const week = await currentWeek();
  const upcoming = await nextWeek();
  const team = await myTeam(userId);
  const empty = { members: [], pot: 0, depositors: 0, upcomingDeposit: null, upcomingPaid: 0 };
  if (!team) return { week, upcoming, team, ...empty };

  const weekIds = [week.id, ...(upcoming && upcoming.id !== week.id ? [upcoming.id] : [])];
  const [roster, deposits, finishes] = await Promise.all([
    rpc<{ user_id: string; display_name: string }[]>('team_roster', { p_team_id: team.id }),
    supabase
      .from('team_deposits')
      .select('season_id, user_id, tx_signature')
      .eq('team_id', team.id)
      .in('season_id', weekIds),
    supabase
      .from('daily_finishes')
      .select('user_id, points, day_index')
      .match({ team_id: team.id, season_id: week.id }),
  ]);
  const paid = unwrap<{ season_id: number; user_id: string; tx_signature: string | null }[]>(deposits);
  const done = unwrap<{ user_id: string; points: number; day_index: number }[]>(finishes);
  const now = paid.filter((d) => d.season_id === week.id);
  const next = paid.filter((d) => d.season_id === upcoming?.id);
  const today = dayIndex(week);
  const members = roster
    .map((m) => ({
      ...m,
      deposited: now.some((d) => d.user_id === m.user_id),
      points: done.filter((f) => f.user_id === m.user_id).reduce((sum, f) => sum + f.points, 0),
      finishedToday: done.some((f) => f.user_id === m.user_id && f.day_index === today),
    }))
    .sort((a, b) => b.points - a.points || a.display_name.localeCompare(b.display_name));
  return {
    week,
    upcoming,
    team,
    members,
    pot: now.length * STAKE,
    depositors: now.length,
    upcomingDeposit: next.find((d) => d.user_id === userId) ?? null,
    upcomingPaid: next.length,
  };
}

export interface GlobalRow {
  team_id: string;
  name: string;
  total: number;
  depositors: number;
  average: number;
  is_top: boolean;
  tx_signature: string | null;
}

/** Every team racing this week, best average per depositing member first. */
export async function loadGlobal(week?: Week): Promise<{ week: Week; rows: GlobalRow[] }> {
  const w = week ?? (await currentWeek());
  const [teams, deposits, finishes, results] = await Promise.all([
    supabase.from('teams').select('id, name'),
    supabase.from('team_deposits').select('team_id, tx_signature').eq('season_id', w.id),
    supabase.from('daily_finishes').select('team_id, points, tx_signature').eq('season_id', w.id),
    supabase.from('team_results').select('team_id, is_top, tx_signature').eq('season_id', w.id),
  ]);
  const paid = unwrap<{ team_id: string; tx_signature: string | null }[]>(deposits);
  const done = unwrap<{ team_id: string; points: number; tx_signature: string | null }[]>(finishes);
  const settled = unwrap<{ team_id: string; is_top: boolean; tx_signature: string | null }[]>(results);
  const rows = unwrap<{ id: string; name: string }[]>(teams)
    .map((t) => {
      const depositors = paid.filter((d) => d.team_id === t.id).length;
      const total = done.filter((f) => f.team_id === t.id).reduce((sum, f) => sum + f.points, 0);
      const result = settled.find((r) => r.team_id === t.id);
      return {
        team_id: t.id,
        name: t.name,
        total,
        depositors,
        average: depositors ? total / depositors : 0,
        is_top: !!result?.is_top,
        tx_signature:
          result?.tx_signature ??
          done.filter((f) => f.team_id === t.id && f.tx_signature).at(-1)?.tx_signature ??
          paid.find((d) => d.team_id === t.id)?.tx_signature ??
          null,
      };
    })
    // Fewer than five deposits sits the week out (once deposits have closed).
    .filter((r) => r.depositors > 0 && (dayIndex(w) < 0 || r.depositors >= 5))
    .sort((a, b) => b.average - a.average || a.name.localeCompare(b.name));
  return { week: w, rows };
}

export interface AllTimeRow {
  team_id: string;
  name: string;
  points: number;
  wins: number;
  titles: number;
}
export const loadAllTime = () => rpc<AllTimeRow[]>('all_time_teams');

export interface Today {
  week: Week;
  day: number;
  exercises: Exercise[];
  done: Set<number>;
  view: TeamView;
}

export async function loadToday(userId: string): Promise<Today> {
  const view = await loadTeam(userId);
  const week = view.week;
  const day = dayIndex(week);
  if (day < 0 || day > 5) return { week, day, exercises: [], done: new Set(), view };
  const [exercises, progress] = await Promise.all([
    supabase
      .from('milestone_templates')
      .select('*')
      .match({ plan: weekOfSeason(week), day_index: day })
      .order('position'),
    supabase
      .from('exercise_progress')
      .select('position, completed_at')
      .match({ week_id: week.id, day_index: day, user_id: userId }),
  ]);
  return {
    week,
    day,
    view,
    exercises: unwrap<Exercise[]>(exercises),
    done: new Set(
      unwrap<{ position: number; completed_at: string | null }[]>(progress)
        .filter((p) => p.completed_at)
        .map((p) => p.position),
    ),
  };
}

export const startExercise = (position: number) => rpc('start_exercise', { p_position: position });
export const finishExercise = (position: number, proof: Record<string, unknown>) =>
  rpc('finish_exercise', { p_position: position, p_proof: proof });

export const completeMilestone = async () =>
  (
    await callFunction<{ completion: { finish_rank: number; points: number; bonus: number } }>(
      'complete-milestone',
      {},
    )
  ).completion;

export type PrizeKind = 'team' | 'grand' | 'season';

export interface Prize {
  week: Week;
  kind: PrizeKind;
  amount: number;
}

interface Winner {
  userId: string;
  amount: number;
}

export interface Results {
  /** The week whose results are on screen. */
  week: Week;
  team: Team | null;
  settled: boolean;
  winners: { name: string; amount: number }[];
  teamTx: string | null;
  global: GlobalRow[];
  /** Everything not yet claimed, from this week or any earlier one. */
  prizes: Prize[];
  claimed: { kind: PrizeKind; tx_signature: string; week: Week }[];
  /** Set once this week's four-week season is settled. */
  champions: string[];
  isChampion: boolean;
}

/** The week in its rest day, or else the last one that finished. */
export async function loadResults(userId: string): Promise<Results> {
  const current = await currentWeek();
  let week = current;
  if (dayIndex(current) < 6) {
    const earlier = unwrap<Week | null>(
      await supabase
        .from('season_weeks')
        .select('*')
        .eq('chain_number', current.chain_number - 1)
        .maybeSingle(),
    );
    if (earlier) week = earlier;
  }
  const team = await myTeam(userId);

  const [results, deposits, claims, champions, weeks, teams, global] = await Promise.all([
    supabase.from('team_results').select('season_id, team_id, claimable, is_top, tx_signature'),
    supabase.from('team_deposits').select('season_id, team_id').eq('user_id', userId),
    supabase.from('prize_claims').select('season_id, kind, amount, tx_signature').eq('user_id', userId),
    supabase.from('season_champions').select('first_chain, team_id, season_id'),
    supabase.from('season_weeks').select('*').eq('kind', 'team'),
    supabase.from('teams').select('id, name'),
    loadGlobal(week),
  ]);
  const allResults = unwrap<
    {
      season_id: number;
      team_id: string;
      claimable: Winner[];
      is_top: boolean;
      tx_signature: string | null;
    }[]
  >(results);
  const mine = unwrap<{ season_id: number; team_id: string }[]>(deposits);
  const taken = unwrap<{ season_id: number; kind: PrizeKind; tx_signature: string }[]>(claims);
  const champs = unwrap<{ first_chain: number; team_id: string; season_id: number }[]>(champions);
  const byId = new Map(unwrap<Week[]>(weeks).map((w) => [w.id, w]));
  const teamNames = new Map(unwrap<{ id: string; name: string }[]>(teams).map((t) => [t.id, t.name]));

  const prizes: Prize[] = [];
  const add = (weekId: number, kind: PrizeKind, amount: number) => {
    const w = byId.get(weekId);
    if (w && amount > 0 && !taken.some((c) => c.season_id === weekId && c.kind === kind)) {
      prizes.push({ week: w, kind, amount });
    }
  };
  for (const d of mine) {
    const ofWeek = allResults.filter((r) => r.season_id === d.season_id);
    const result = ofWeek.find((r) => r.team_id === d.team_id);
    if (!result) continue;
    add(d.season_id, 'team', result.claimable.find((c) => c.userId === userId)?.amount ?? 0);
    if (result.is_top && byId.get(d.season_id)?.global_tx) {
      add(d.season_id, 'grand', GRAND / ofWeek.filter((r) => r.is_top).length);
    }
    if (champs.some((c) => c.season_id === d.season_id && c.team_id === d.team_id)) {
      add(d.season_id, 'season', SEASON_PRIZE / champs.filter((c) => c.season_id === d.season_id).length);
    }
  }

  // Show my team of that week, even if I have changed teams since.
  const teamId = mine.find((d) => d.season_id === week.id)?.team_id ?? team?.id;
  const result = allResults.find((r) => r.season_id === week.id && r.team_id === teamId);
  const best = (result?.claimable ?? []).filter((c) => c.amount > STAKE);
  const names = best.length
    ? await rpc<{ user_id: string; display_name: string }[]>('player_names', {
        p_ids: best.map((c) => c.userId),
      })
    : [];
  const first = week.chain_number - ((week.week_no - 1) % 4);
  const seasonChamps = champs.filter((c) => c.first_chain === first);

  return {
    week,
    team: teamId ? { id: teamId, name: teamNames.get(teamId) ?? '', invite_code: '' } : null,
    settled: !!result,
    winners: best.map((c) => ({
      name: names.find((n) => n.user_id === c.userId)?.display_name ?? 'A teammate',
      amount: c.amount,
    })),
    teamTx: result?.tx_signature ?? null,
    global: global.rows,
    prizes,
    claimed: taken.flatMap((c) => {
      const w = byId.get(c.season_id);
      return w ? [{ kind: c.kind, tx_signature: c.tx_signature, week: w }] : [];
    }),
    champions: seasonChamps.map((c) => teamNames.get(c.team_id) ?? ''),
    isChampion: seasonChamps.some((c) =>
      mine.some((d) => d.season_id === c.season_id && d.team_id === c.team_id),
    ),
  };
}

const team = <T>(action: string, extra: Record<string, unknown> = {}) =>
  callFunction<T>('team', { action, ...extra });

export const getTestUsdc = () => team('faucet');

export async function deposit() {
  const prepared = await team<{ transaction: string; weekId: number }>('prepare_deposit');
  const signature = await signAndSubmit(prepared.transaction);
  await team('confirm_deposit', { signature, weekId: prepared.weekId });
}

export const settleTeam = (weekId: number, teamId: string) =>
  team('settle_team', { weekId, teamId });
export const settleGlobal = (weekId: number) => team('settle_global', { weekId });

export async function claim(weekId: number, kind: PrizeKind) {
  const { transaction } = await team<{ transaction: string }>('prepare_claim', { weekId, kind });
  const signature = await signAndSubmit(transaction);
  await team('confirm_claim', { weekId, kind, signature });
}

export async function seasonBadge(weekId: number) {
  return await callFunction<{ mint: string; signature: string }>('badge', { weekId });
}

/** Calls `onChange` when anyone deposits, finishes or a team settles. */
export function useSeasonRealtime(onChange: () => void) {
  useEffect(() => {
    const channel = supabase
      .channel(`season:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'season_pings' }, onChange)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [onChange]);
}
