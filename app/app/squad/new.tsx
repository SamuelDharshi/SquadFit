import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Choice, Field, Screen, Txt } from '@/components/ui';
import { chain, type GoalType } from '@/lib/chain';
import { deviceTimezone, errorText } from '@/lib/format';

export default function NewSquad() {
  const [name, setName] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('steps');
  const [target, setTarget] = useState('50000');
  const [pledge, setPledge] = useState('2');
  const [week, setWeek] = useState(604800);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const goalTarget = Number(target);
  const pledgeAmount = Number(pledge);
  const valid =
    name.trim() &&
    Number.isInteger(goalTarget) &&
    goalTarget > 0 &&
    pledgeAmount > 0 &&
    pledgeAmount <= 100;

  async function create() {
    setBusy(true);
    setError(undefined);
    try {
      const squad = await chain.createSquad({
        name,
        goalType,
        goalTarget,
        pledgeAmount,
        weekLengthSeconds: week,
        timezone: deviceTimezone(),
      });
      router.replace(`/squad/${squad.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field label="Squad name" value={name} onChangeText={setName} maxLength={40} />
      <Txt variant="muted">Goal type</Txt>
      <Choice<GoalType>
        value={goalType}
        onChange={(value) => {
          setGoalType(value);
          setTarget(value === 'steps' ? '50000' : '4');
        }}
        options={[
          { label: 'Steps', value: 'steps' },
          { label: 'Workouts', value: 'workouts' },
        ]}
      />
      <Field
        label={`Weekly goal (${goalType})`}
        value={target}
        onChangeText={setTarget}
        keyboardType="number-pad"
      />
      <Field
        label="Pledge per member (USDC, max 100)"
        value={pledge}
        onChangeText={setPledge}
        keyboardType="numeric"
      />
      <Txt variant="muted">Week length</Txt>
      <Choice
        value={week}
        onChange={setWeek}
        options={[
          { label: '7 days', value: 604800 },
          { label: 'Demo: 2 minutes', value: 120 },
        ]}
      />
      <Button title="Create squad" onPress={create} busy={busy} disabled={!valid} />
      {error && <Txt variant="error">{error}</Txt>}
    </Screen>
  );
}
