import { router } from 'expo-router';

import { Button, Card, Screen, Txt } from '@/components/ui';
import { supabase } from '@/lib/supabase';

const STEPS = [
  ['Make a squad', 'Up to 8 friends, one weekly step or workout goal.'],
  ['Pledge and vouch', 'Lock a small pledge. Back a friend you believe in.'],
  ['Settle the week', 'Hit the goal and get it back, plus a share of what others missed.'],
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
      <Txt variant="muted">This build uses play money: no real USDC moves.</Txt>
      <Button title="Set up my profile" onPress={() => router.push('/profile-setup')} />
      <Button title="Sign out" secondary onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
