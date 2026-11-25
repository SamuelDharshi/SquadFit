import type { Plan } from '../../../supabase/functions/_shared/plan';
import { Card, Txt } from './ui';

export interface StoredPlan {
  id: string;
  title: string;
  plan_json: Plan;
}

export function PlanView({ plan }: { plan: StoredPlan }) {
  const p = plan.plan_json;
  return (
    <Card>
      <Txt variant="heading">{plan.title}</Txt>
      {p.kind === 'recipe' ? (
        <>
          {p.ingredients.map((item, i) => (
            <Txt key={i}>• {item}</Txt>
          ))}
          {p.steps.map((step, i) => (
            <Txt key={i} variant="muted">
              {i + 1}. {step}
            </Txt>
          ))}
        </>
      ) : (
        p.exercises.map((e, i) => (
          <Txt key={i}>
            {e.name}
            {e.sets ? ` · ${e.sets} sets` : ''}
            {e.reps ? ` · ${e.reps} reps` : ''}
            {e.rest_seconds ? ` · rest ${e.rest_seconds}s` : ''}
          </Txt>
        ))
      )}
    </Card>
  );
}
