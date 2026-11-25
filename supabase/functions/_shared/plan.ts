/** Firecrawl JSON schema for imported plans, and clean-up of what comes back. */

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['workout', 'recipe'] },
    title: { type: 'string' },
    exercises: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          sets: { type: 'number' },
          reps: { type: 'string' },
          rest_seconds: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['name'],
      },
    },
    ingredients: { type: 'array', items: { type: 'string' } },
    steps: { type: 'array', items: { type: 'string' } },
  },
  required: ['kind', 'title'],
};

export const PLAN_PROMPT =
  'Extract the workout plan on this page. If it is a recipe instead, set kind to "recipe" and fill ingredients and steps. Do not invent anything that is not on the page.';

export interface Exercise {
  name: string;
  sets: number | null;
  reps: string | null;
  rest_seconds: number | null;
  notes: string;
}

export type Plan =
  | { kind: 'workout'; title: string; exercises: Exercise[] }
  | { kind: 'recipe'; title: string; ingredients: string[]; steps: string[] };

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : null);
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50) : []);

/** The page content is untrusted: keep only the known fields. Null if there is no plan. */
export function normalisePlan(raw: unknown): Plan | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const title = text(r.title, 120) || 'Imported plan';
  if (r.kind === 'recipe') {
    const ingredients = list(r.ingredients)
      .map((i) => text(i))
      .filter(Boolean);
    const steps = list(r.steps)
      .map((s) => text(s, 500))
      .filter(Boolean);
    return ingredients.length ? { kind: 'recipe', title, ingredients, steps } : null;
  }
  const exercises = list(r.exercises)
    .map((e) => {
      const x = (e ?? {}) as Record<string, unknown>;
      return {
        name: text(x.name, 80),
        sets: count(x.sets),
        reps: text(String(x.reps ?? ''), 30) || null,
        rest_seconds: count(x.rest_seconds),
        notes: text(x.notes, 300),
      };
    })
    .filter((e) => e.name);
  return exercises.length ? { kind: 'workout', title, exercises } : null;
}

export function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}
