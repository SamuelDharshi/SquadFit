import {
  SdkAvailabilityStatus,
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  readRecords,
  requestPermission,
} from 'react-native-health-connect';

import { localDate } from './format';
import { callFunction } from './supabase';

export type HealthStatus = 'unavailable' | 'needs_permission' | 'ready';

export interface SyncResult {
  status: HealthStatus;
  saved: number;
  /** Days rejected for exceeding the daily step cap. */
  flagged: string[];
}

const SYNC_DAYS = 7;

async function hasStepPermission() {
  const granted = await getGrantedPermissions();
  return granted.some((p) => p.accessType === 'read' && p.recordType === 'Steps');
}

export async function healthStatus(): Promise<HealthStatus> {
  try {
    if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
    if (!(await initialize())) return 'unavailable';
    return (await hasStepPermission()) ? 'ready' : 'needs_permission';
  } catch {
    return 'unavailable';
  }
}

export async function requestHealthAccess(): Promise<HealthStatus> {
  if ((await healthStatus()) === 'unavailable') return 'unavailable';
  await requestPermission([
    { accessType: 'read', recordType: 'Steps' },
    { accessType: 'read', recordType: 'ExerciseSession' },
    { accessType: 'read', recordType: 'BackgroundAccessPermission' },
  ]);
  return healthStatus();
}

async function readDay(daysAgo: number) {
  const start = new Date();
  start.setDate(start.getDate() - daysAgo);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const timeRangeFilter = {
    operator: 'between' as const,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
  };

  const steps = await aggregateRecord({ recordType: 'Steps', timeRangeFilter });
  // Exercise access is optional: someone may grant steps only.
  const workouts = await readRecords('ExerciseSession', { timeRangeFilter })
    .then((r) => Math.min(10, r.records.length))
    .catch(() => 0);

  return {
    date: localDate(start),
    steps: Math.round(steps.COUNT_TOTAL ?? 0),
    workouts,
    source: 'health_connect' as const,
  };
}

/** Reads the last week from Health Connect and sends it to the server. */
export async function syncActivity(): Promise<SyncResult> {
  const status = await healthStatus();
  if (status !== 'ready') return { status, saved: 0, flagged: [] };

  const days = [];
  for (let i = 0; i < SYNC_DAYS; i++) days.push(await readDay(i));
  const active = days.filter((d) => d.steps > 0 || d.workouts > 0);
  if (!active.length) return { status, saved: 0, flagged: [] };

  const res = await callFunction<{ saved: string[]; flagged: string[] }>('sync-activity', {
    days: active,
  });
  return { status, saved: res.saved.length, flagged: res.flagged };
}

/** Manual fallback. Workouts only: steps are never typed in. */
export async function logWorkout(): Promise<void> {
  await callFunction('sync-activity', {
    days: [{ date: localDate(), steps: 0, workouts: 1, source: 'manual' }],
  });
}
