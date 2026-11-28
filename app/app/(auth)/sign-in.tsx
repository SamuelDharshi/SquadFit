import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Field, Logo, Screen, Txt } from '@/components/ui';
import { errorText } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { photos } from '@/theme';

// Seeded accounts for stage demos against a local database.
const DEMO = process.env.EXPO_PUBLIC_DEMO_MODE === '1';
const DEMO_USERS = ['priya', 'ravi', 'arjun', 'meera'];

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<{ error: Error | null }>, then?: () => void) {
    setBusy(true);
    setError(undefined);
    const { error } = await action();
    setBusy(false);
    if (error) setError(errorText(error));
    else then?.();
  }

  const sendCode = () =>
    run(
      () => supabase.auth.signInWithOtp({ email: email.trim() }),
      () => setSent(true),
    );
  const verify = () =>
    run(() => supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' }));

  return (
    <Screen
      heroImage={photos.athletes}
      hero={
        <>
          <View style={{ alignSelf: 'flex-start' }}>
            <Logo size={52} />
          </View>
          <Txt variant="hero">SquadFit</Txt>
          <Txt variant="muted">Your friends, your goals, something on the line.</Txt>
        </>
      }>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        editable={!sent}
      />
      {sent ? (
        <>
          <Field
            label="6-digit code from your email"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Button title="Sign in" icon="arrow-forward" dark onPress={verify} busy={busy} disabled={code.length < 6} />
          <Button title="Use a different email" onPress={() => setSent(false)} secondary />
        </>
      ) : (
        <Button
          title="Email me a code"
          icon="arrow-forward"
          dark
          onPress={sendCode}
          busy={busy}
          disabled={!email.includes('@')}
        />
      )}
      {error && <Txt variant="error">{error}</Txt>}
      {DEMO && (
        <Card>
          <Txt variant="heading">Demo accounts</Txt>
          {DEMO_USERS.map((name) => (
            <Button
              key={name}
              title={`Sign in as ${name[0].toUpperCase()}${name.slice(1)}`}
              secondary
              onPress={() =>
                run(() =>
                  supabase.auth.signInWithPassword({
                    email: `${name}@squadfit.test`,
                    password: 'squadfit-demo',
                  }),
                )
              }
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}
