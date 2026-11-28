/** The rep counter, fed with made-up joint positions. */
import { describe, expect, it } from 'vitest';
import { createCounter, moveFor, type Move, type Point } from '../../app/src/lib/reps';

const body = (joints: Record<number, [number, number]>): Point[] =>
  Array.from({ length: 33 }, (_, i) => (joints[i] ? [...joints[i], 1] : [0, 0, 0]) as Point);

// One leg, side on: hip, knee, ankle.
const standing = body({ 23: [0.5, 0.4], 25: [0.5, 0.6], 27: [0.5, 0.8] });
const squatting = body({ 23: [0.3, 0.6], 25: [0.5, 0.6], 27: [0.5, 0.8] });

const run = (move: Move, frames: (Point[] | null)[]) => {
  const count = createCounter(move);
  return frames.map((f) => count(f)).at(-1)!;
};
const hold = (frame: Point[]) => [frame, frame, frame];

describe('rep counter', () => {
  it('knows which exercises the camera counts', () => {
    expect(moveFor('20 squats')).toBe('knee');
    expect(moveFor('17 push-ups')).toBe('elbow');
    expect(moveFor('100 skips')).toBeNull();
  });

  it('counts one rep for down and up', () => {
    const set = [...hold(standing), ...hold(squatting), ...hold(standing)];
    expect(run('knee', set).reps).toBe(1);
    expect(run('knee', [...set, ...hold(squatting), ...hold(standing)]).reps).toBe(2);
  });

  it('ignores a single jittery frame and staying down', () => {
    expect(run('knee', [...hold(standing), squatting, ...hold(standing)]).reps).toBe(0);
    expect(run('knee', [...hold(standing), ...hold(squatting), ...hold(squatting)]).reps).toBe(0);
  });

  it('does not count a set that starts at the bottom', () => {
    expect(run('knee', [...hold(squatting), ...hold(standing)]).reps).toBe(0);
  });

  it('counts nothing when the body is out of view', () => {
    expect(run('knee', [null, body({})])).toEqual({ reps: 0, visible: false });
  });

  it('counts a jumping jack facing the camera', () => {
    const arms = { 11: [0.45, 0.3], 12: [0.55, 0.3] } as Record<number, [number, number]>;
    const closed = body({ ...arms, 15: [0.42, 0.6], 16: [0.58, 0.6], 27: [0.47, 0.9], 28: [0.53, 0.9] });
    const open = body({ ...arms, 15: [0.35, 0.1], 16: [0.65, 0.1], 27: [0.35, 0.9], 28: [0.65, 0.9] });
    expect(run('jack', [...hold(closed), ...hold(open), ...hold(closed)]).reps).toBe(1);
  });
});
