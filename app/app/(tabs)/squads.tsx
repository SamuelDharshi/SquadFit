import { router } from 'expo-router';

import { Button, Card, PhotoHero, Screen, Txt } from '@/components/ui';
import { mySquads, useLoad } from '@/lib/data';
import { usdc } from '@/lib/format';
import { photos } from '@/theme';

export default function Squads() {
  const { data, error } = useLoad(mySquads);
  return (
    <Screen>
      <PhotoHero image={photos.runners} height={190} inset>
        <Txt variant="title">Run together</Txt>
        <Txt variant="muted">One goal. One deadline. No hiding.</Txt>
      </PhotoHero>
      {error && <Txt variant="error">{error}</Txt>}
      {data?.map((s) => (
        <Card key={s.id}>
          <Txt variant="heading">{s.name}</Txt>
          <Txt variant="muted">
            {s.goal_target.toLocaleString()} {s.goal_type} a week · {usdc(Number(s.pledge_amount))}{' '}
            pledge
          </Txt>
          <Button title="Open" secondary onPress={() => router.push(`/squad/${s.id}`)} />
        </Card>
      ))}
      {data && !data.length && <Txt variant="muted">No squads yet.</Txt>}
      <Button title="Create a squad" onPress={() => router.push('/squad/new')} />
      <Button title="Join with a code or QR" secondary onPress={() => router.push('/squad/join')} />
    </Screen>
  );
}
