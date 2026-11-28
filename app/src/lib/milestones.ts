/** Daily milestones and the global scoreboard. */
import { useEffect } from 'react';

import { callFunction, supabase } from './supabase';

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

export interface SeasonWeek {
  id: number;
  starts_at: string;
  day_seconds: number;
  effort_scale: number;
  prize_amount: number;
  settled_at: string | null;
}

export interface BoardRow {
  user_id: string;
  display_name: string;
  points: number;
  finish_rank: number;
  tx_signature?: string | null;
  wins?: number;
}

export interface Completion {
  finish_rank: number;
  points: number;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

/** 0..5 are milestone days; 6 or more is rest. */
export const dayIndex = (week: SeasonWeek, now = Date.now()) =>
  Math.floor((now - Date.parse(week.starts_at)) / 1000 / week.day_seconds);

export const secondsLeftInDay = (week: SeasonWeek, now = Date.now()) => {
  const elapsed = (now - Date.parse(week.starts_at)) / 1000;
  return Math.max(0, Math.ceil((dayIndex(week, now) + 1) * week.day_seconds - elapsed));
};

export const isDemo = (week: SeasonWeek) => Number(week.effort_scale) < 1;

/** Points the next finisher would get. */
export const pointsAvailable = (finished: number) => Math.max(0, 5 - finished);

/** What the player has to do. Mirrors required_seconds() in the database. */
export function targetFor(exercise: Exercise, week: SeasonWeek) {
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

export interface Today {
  week: SeasonWeek;
  day: number;
  exercises: Exercise[];
  done: Set<number>;
  finishers: BoardRow[];
  mine: Completion | null;
  demoAllowed: boolean;
}

export async function loadToday(userId: string): Promise<Today> {
  const week = await rpc<SeasonWeek>('current_season_week');
  const day = dayIndex(week);
  const settings = await supabase.from('app_settings').select('demo_mode').maybeSingle();
  const base = { week, day, demoAllowed: !!settings.data?.demo_mode };
  if (day > 5) return { ...base, exercises: [], done: new Set(), finishers: [], mine: null };

  const key = { week_id: week.id, day_index: day };
  const [exercises, progress, finishers, mine] = await Promise.all([
    supabase.from('milestone_templates').select('*').eq('day_index', day).order('position'),
    supabase.from('exercise_progress').select('position, completed_at').match({ ...key, user_id: userId }),
    rpc<BoardRow[]>('board_today', { p_week_id: week.id, p_day: day }),
    supabase
      .from('daily_completions')
      .select('finish_rank, points')
      .match({ ...key, user_id: userId })
      .maybeSingle(),
  ]);
  return {
    ...base,
    exercises: unwrap<Exercise[]>(exercises),
    done: new Set(
      unwrap<{ position: number; completed_at: string | null }[]>(progress)
        .filter((p) => p.completed_at)
        .map((p) => p.position),
    ),
    finishers,
    mine: unwrap<Completion | null>(mine),
  };
}

export const startExercise = (position: number) => rpc('start_exercise', { p_position: position });

export const finishExercise = (position: number, proof: Record<string, unknown>) =>
  rpc('finish_exercise', { p_position: position, p_proof: proof });

export const completeMilestone = async () =>
  (await callFunction<{ completion: Completion }>('complete-milestone', {})).completion;

export const startDemoWeek = () =>
  rpc<SeasonWeek>('start_demo_week', { p_day_seconds: 180, p_effort_scale: 0.05 });

export type BoardTab = 'today' | 'week' | 'all';

export async function loadBoard(tab: BoardTab): Promise<{ week: SeasonWeek; rows: BoardRow[] }> {
  const week = await rpc<SeasonWeek>('current_season_week');
  const rows =
    tab === 'today'
      ? await rpc<BoardRow[]>('board_today', { p_week_id: week.id, p_day: Math.min(5, dayIndex(week)) })
      : tab === 'week'
        ? await rpc<BoardRow[]>('board_week', { p_week_id: week.id })
        : await rpc<BoardRow[]>('board_all_time');
  return { week, rows };
}

export interface Winner {
  user_id: string;
  display_name: string;
  amount: number;
  claimed: boolean;
}

export async function loadResults() {
  const week = await rpc<SeasonWeek>('current_season_week');
  const [board, winners] = await Promise.all([
    rpc<BoardRow[]>('board_week', { p_week_id: week.id }),
    rpc<Winner[]>('season_winner_names', { p_week_id: week.id }),
  ]);
  return { week, board, winners };
}

export const settleSeasonWeek = (weekId: number) =>
  rpc('settle_season_week', { p_week_id: weekId });

export const claimPrize = (weekId: number) => rpc('claim_prize', { p_week_id: weekId });

/** Calls `onChange` whenever anyone finishes a milestone or a week is settled. */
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

export const explorerUrl = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
