import { describe, expect, it } from 'vitest';
import { checkDay, mergeDay, type DayInput } from '../functions/_shared/activity';
import { isPublicHttpUrl, normalisePlan } from '../functions/_shared/plan';

const now = new Date('2026-11-27T12:00:00Z');
const day = (over: Partial<DayInput> = {}): DayInput => ({
  date: '2026-11-27',
  steps: 8000,
  workouts: 0,
  source: 'health_connect',
  ...over,
});

describe('activity rules', () => {
  it('flags more than 40,000 steps', () => {
    expect(checkDay(day({ steps: 40_000 }), now)).toBe('ok');
    expect(checkDay(day({ steps: 40_001 }), now)).toBe('flagged');
  });
  it('rejects typed-in steps, future, stale and impossible dates', () => {
    expect(checkDay(day({ source: 'manual' }), now)).toBe('invalid');
    expect(checkDay(day({ date: '2026-12-01' }), now)).toBe('invalid');
    expect(checkDay(day({ date: '2026-10-01' }), now)).toBe('invalid');
    expect(checkDay(day({ date: '2026-11-31' }), now)).toBe('invalid');
  });
  it('keeps manual workouts through a later sync', () => {
    const logged = mergeDay(day(), day({ source: 'manual', steps: 0, workouts: 1 }));
    expect(logged).toMatchObject({ steps: 8000, workouts: 1 });
    expect(mergeDay(logged, day({ steps: 9000 }))).toMatchObject({ steps: 9000, workouts: 1 });
  });
});

describe('plan import', () => {
  it('keeps known fields and drops empty exercises', () => {
    const raw = {
      kind: 'workout',
      title: 'A',
      evil: 1,
      exercises: [{ name: 'Squat', sets: 3, reps: 12 }, {}],
    };
    expect(normalisePlan(raw)).toEqual({
      kind: 'workout',
      title: 'A',
      exercises: [{ name: 'Squat', sets: 3, reps: '12', rest_seconds: null, notes: '' }],
    });
    expect(normalisePlan({ title: 'nothing' })).toBeNull();
  });
  it('accepts only http(s) URLs', () => {
    expect(isPublicHttpUrl('https://example.com/x')).toBe(true);
    expect(isPublicHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isPublicHttpUrl('hello')).toBe(false);
  });
});
