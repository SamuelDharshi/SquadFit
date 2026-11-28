import { router } from 'expo-router';

import { Button, Card, Screen, Txt } from '@/components/ui';
import { supabase } from '@/lib/supabase';

const STEPS = [
  ['Make a team', '5 to 8 friends with a team name.'],
  ['Deposit and race', '2 USDC each. Do the daily five before your teammates.'],
  ['Saturday', 'The top scorer takes the pot plus 20. The best team wins 50 each.'],
];

export default function Onboarding() {
  return (
    <Screen safeTop>
      <Txt variant="title">How SquadFit works</Txt>
      {STEPS.map(([title, text]) => (
        <Card key={title}>
          <Txt variant="heading">{title}</Txt>
          <Txt variant="muted">{text}</Txt>
        </Card>
      ))}
      <Txt variant="muted">Devnet only: test USDC, no real money.</Txt>
      <Button title="Set up my profile" onPress={() => router.push('/profile-setup')} />
      <Button title="Sign out" secondary onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
