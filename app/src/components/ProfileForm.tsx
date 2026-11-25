import { useState } from 'react';

import { errorText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { Button, Field, Txt } from './ui';

const optionalNumber = (text: string) => (text.trim() ? Number(text) : null);

export function ProfileForm({ submitLabel }: { submitLabel: string }) {
  const { session, profile, refreshProfile } = useSession();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [age, setAge] = useState(profile?.age?.toString() ?? '');
  const [height, setHeight] = useState(profile?.height_cm?.toString() ?? '');
  const [weight, setWeight] = useState(profile?.weight_kg?.toString() ?? '');
  const [goal, setGoal] = useState(profile?.goal_text ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  async function save() {
    setBusy(true);
    setMessage(undefined);
    const { error } = await supabase.from('profiles').upsert({
      id: session!.user.id,
      display_name: name.trim(),
      age: optionalNumber(age),
      height_cm: optionalNumber(height),
      weight_kg: optionalNumber(weight),
      goal_text: goal.trim() || null,
    });
    setBusy(false);
    if (error) {
      const text = error.message.includes('check constraint')
        ? 'Check the values: age 13–100, height 80–250 cm, weight 25–300 kg.'
        : errorText(error);
      setMessage({ text, error: true });
      return;
    }
    setMessage({ text: 'Saved.', error: false });
    await refreshProfile();
  }

  return (
    <>
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} />
      <Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
      <Field label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="numeric" />
      <Field label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="numeric" />
      <Field label="Your goal" value={goal} onChangeText={setGoal} placeholder="Run 5 km" />
      <Button title={submitLabel} onPress={save} busy={busy} disabled={!name.trim()} />
      {message && <Txt variant={message.error ? 'error' : 'muted'}>{message.text}</Txt>}
    </>
  );
}
