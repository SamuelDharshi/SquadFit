import { router } from 'expo-router';
import { View } from 'react-native';

import { bodyStats, fromSteps } from '@/lib/body';
import type { Profile } from '@/lib/session';
import { Button, Card, Txt, styles } from './ui';

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: '45%' }}>
      <Txt variant="title">{value}</Txt>
      <Txt variant="label">{label}</Txt>
    </View>
  );
}

export function BodyStats({ profile, steps }: { profile: Profile; steps: number }) {
  const body = bodyStats(profile);
  const walk = fromSteps(steps, profile.height_cm, profile.weight_kg);

  return (
    <Card>
      <Txt variant="heading">Your body</Txt>
      {body ? (
        <>
          <View style={styles.row}>
            <Figure value={String(body.bmi)} label={body.category ? `BMI · ${body.category}` : 'BMI'} />
            <Figure value={`${body.waterLitres} L`} label="Water a day" />
            <Figure value={`${walk.km} km`} label="Walked today" />
            <Figure value={String(walk.kcal)} label="Kcal from steps" />
          </View>
          {body.healthyKg && (
            <Txt variant="muted">
              Healthy-range weight for your height: {body.healthyKg[0]}–{body.healthyKg[1]} kg.
            </Txt>
          )}
          <Txt variant="muted">
            Estimates only. BMI ignores muscle and body shape; this is not medical advice.
          </Txt>
        </>
      ) : (
        <>
          <Txt variant="muted">Add your height and weight to see BMI and daily estimates.</Txt>
          <Button title="Add details" secondary onPress={() => router.push('/profile')} />
        </>
      )}
    </Card>
  );
}
