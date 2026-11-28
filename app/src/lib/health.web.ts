/** Health Connect is Android only; in the browser, only manual workouts work. */
import { localDate } from './format';
import type { HealthStatus, SyncResult } from './health';
import { callFunction } from './supabase';

export async function healthStatus(): Promise<HealthStatus> {
  return 'unavailable';
}

export const requestHealthAccess = healthStatus;

export async function syncActivity(): Promise<SyncResult> {
  return { status: 'unavailable', saved: 0, flagged: [] };
}

export async function readTodaysRuns(): Promise<{ meters: number; seconds: number }> {
  throw new Error('health_connect_required');
}

export async function logWorkout(): Promise<void> {
  await callFunction('sync-activity', {
    days: [{ date: localDate(), steps: 0, workouts: 1, source: 'manual' }],
  });
}
