import { router } from 'expo-router';
import { useState } from 'react';

import { PlanView, type StoredPlan } from '@/components/PlanView';
import { Button, Field, Screen, Txt } from '@/components/ui';
import { errorText } from '@/lib/format';
import { callFunction } from '@/lib/supabase';

export default function ImportPlan() {
  const [url, setUrl] = useState('');
  const [plan, setPlan] = useState<StoredPlan>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run() {
    setBusy(true);
    setError(undefined);
    setPlan(undefined);
    try {
      setPlan((await callFunction<{ plan: StoredPlan }>('import-plan', { url: url.trim() })).plan);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  return (
    <Screen>
      <Field
        label="Link to a workout plan or recipe"
        value={url}
        onChangeText={setUrl}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Button title="Import" onPress={run} busy={busy} disabled={!url.trim()} />
      {busy && <Txt variant="muted">Reading the page. This can take a minute.</Txt>}
      {error && <Txt variant="error">{error}</Txt>}
      {plan && (
        <>
          <PlanView plan={plan} />
          <Button
            title="Start with coach"
            onPress={() => router.replace({ pathname: '/coach', params: { plan: plan.id } })}
          />
        </>
      )}
    </Screen>
  );
}
