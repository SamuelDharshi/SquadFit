/**
 * Counts reps from body-joint positions (MediaPipe's 33 pose landmarks).
 * Pure code: the camera page sends the points, this decides what a rep is.
 */

/** [x, y, visibility]. x is already scaled by the picture's aspect ratio. */
export type Point = [number, number, number];

export type Move = 'knee' | 'elbow' | 'hip' | 'jack' | 'feet' | 'burpee' | 'drive' | 'kick';

const MOVES: Record<string, Move> = {
  squats: 'knee',
  'jump squats': 'knee',
  lunges: 'knee',
  'reverse lunges': 'knee',
  'jumping lunges': 'knee',
  'tuck jumps': 'knee',
  'push-ups': 'elbow',
  'pike push-ups': 'elbow',
  'tricep dips': 'elbow',
  'sit-ups': 'hip',
  'leg raises': 'hip',
  'jumping jacks': 'jack',
  'star jumps': 'jack',
  'plank jacks': 'feet',
  burpees: 'burpee',
  'squat thrusts': 'burpee',
  'high knees': 'drive',
  'mountain climbers': 'drive',
  'butt kicks': 'kick',
};

/** The camera counts this exercise, or null (skips and hops are self-counted). */
export const moveFor = (name: string): Move | null =>
  MOVES[name.replace(/^\d+\s+/, '').toLowerCase()] ?? null;

export const HOW_TO_STAND: Record<Move, string> = {
  knee: 'Stand side on or at an angle, whole body in view.',
  elbow: 'Put the phone to your side, arms and shoulders in view.',
  hip: 'Put the phone to your side, whole body in view.',
  jack: 'Face the camera, whole body in view.',
  feet: 'Face the camera in a plank, feet in view.',
  burpee: 'Put the phone to your side, with room to drop to the floor.',
  drive: 'Stand side on, whole body in view.',
  kick: 'Stand side on, whole body in view.',
};

// Landmark numbers, left then right.
const SHOULDER = [11, 12];
const ELBOW = [13, 14];
const WRIST = [15, 16];
const HIP = [23, 24];
const KNEE = [25, 26];
const ANKLE = [27, 28];
const SEEN = 0.5;

const seen = (p: Point[], ids: number[]) => ids.every((i) => p[i] && p[i][2] >= SEEN);

/** Angle in degrees at b. */
function angle(a: Point, b: Point, c: Point) {
  const d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(a[1] - b[1], a[0] - b[0]));
  const degrees = (d * 180) / Math.PI;
  return degrees > 180 ? 360 - degrees : degrees;
}

/** The joint angle on each side that the camera can see. */
const angles = (p: Point[], [a, b, c]: number[][]) =>
  [0, 1].map((side) =>
    seen(p, [a[side], b[side], c[side]]) ? angle(p[a[side]], p[b[side]], p[c[side]]) : null,
  );

/** true: the working position. false: the rest position. null: in between or hidden. */
type Phase = boolean | null;

const band = (value: number | null, working: (v: number) => boolean, rest: (v: number) => boolean) =>
  value === null ? null : working(value) ? true : rest(value) ? false : null;

const smallest = (values: (number | null)[]) => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? Math.min(...known) : null;
};

/** One entry per independently counted side, or null when the body is hidden. */
function phases(move: Move, p: Point[]): Phase[] | null {
  const below = (limit: number) => (v: number) => v < limit;
  const above = (limit: number) => (v: number) => v > limit;
  const bent = (joints: number[][], down: number, up: number) => {
    const value = smallest(angles(p, joints));
    return value === null ? null : [band(value, below(down), above(up))];
  };
  const eachSide = (joints: number[][], down: number, up: number) => {
    const values = angles(p, joints);
    return values.every((v) => v === null)
      ? null
      : values.map((v) => band(v, below(down), above(up)));
  };

  switch (move) {
    case 'knee':
      return bent([HIP, KNEE, ANKLE], 105, 155);
    case 'elbow':
      return bent([SHOULDER, ELBOW, WRIST], 100, 150);
    case 'hip':
      return bent([SHOULDER, HIP, KNEE], 105, 140);
    case 'drive':
      return eachSide([SHOULDER, HIP, KNEE], 115, 150);
    case 'kick':
      return eachSide([HIP, KNEE, ANKLE], 75, 145);
    case 'jack':
    case 'feet': {
      if (!seen(p, [...SHOULDER, ...ANKLE])) return null;
      const shoulders = Math.abs(p[11][0] - p[12][0]);
      const spread = Math.abs(p[27][0] - p[28][0]) / Math.max(shoulders, 0.01);
      if (move === 'feet') return [spread > 1.5 ? true : spread < 1.1 ? false : null];
      if (!seen(p, WRIST)) return null;
      const handsUp = p[15][1] < p[11][1] && p[16][1] < p[12][1];
      const handsDown = p[15][1] > p[11][1] && p[16][1] > p[12][1];
      return [handsUp && spread > 1.4 ? true : handsDown && spread < 1.3 ? false : null];
    }
    case 'burpee': {
      // Down on the floor the torso is flat; standing it is upright.
      const side = [0, 1].find((s) => seen(p, [SHOULDER[s], HIP[s]]));
      if (side === undefined) return null;
      const dx = Math.abs(p[SHOULDER[side]][0] - p[HIP[side]][0]);
      const dy = p[HIP[side]][1] - p[SHOULDER[side]][1];
      return [dx > Math.abs(dy) * 1.4 ? true : dy > dx * 2 ? false : null];
    }
  }
}

export interface Counter {
  reps: number;
  visible: boolean;
}

/**
 * A rep is the working position then back to rest, each held for two frames so
 * one jittery frame cannot count.
 */
export function createCounter(move: Move) {
  const sides = [0, 1].map(() => ({ working: false, rested: false, candidate: null as Phase, frames: 0 }));
  let reps = 0;
  return (points: Point[] | null): Counter => {
    const now = points ? phases(move, points) : null;
    if (!now) return { reps, visible: false };
    now.forEach((phase, i) => {
      const side = sides[i];
      if (phase === null) {
        side.frames = 0;
        return;
      }
      side.frames = phase === side.candidate ? side.frames + 1 : 1;
      side.candidate = phase;
      if (side.frames !== 2) return;
      if (phase) {
        // Only counts if the rest position was seen first.
        side.working = side.rested;
      } else {
        if (side.working) reps += 1;
        side.working = false;
        side.rested = true;
      }
    });
    return { reps, visible: true };
  };
}
