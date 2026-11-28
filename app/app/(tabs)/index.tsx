import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { BodyStats } from '@/components/BodyStats';

import { Avatar, Button, Card, ProgressBar, Ring, Screen, Stat, Txt, styles } from '@/components/ui';
import { chain } from '@/lib/chain';
import { mySquads, useLoad } from '@/lib/data';
import { errorText, localDate, timeLeft } from '@/lib/format';
import { logWorkout, requestHealthAccess, healthStatus, syncActivity } from '@/lib/health';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { photos, useColors } from '@/theme';

const DEFAULT_DAILY_STEPS = 8000;

export default function Home() {
  const c = useColors();
  const { session, profile } = useSession();
  const userId = session!.user.id;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

  const load = useCallback(async () => {
    const [today, squads, streak, health] = await Promise.all([
      supabase
        .from('daily_activity')
        .select('steps, workouts')
        .match({ user_id: userId, date: localDate() })
        .maybeSingle(),
      mySquads(),
      chain.getStreak(userId),
      healthStatus(),
    ]);
    if (today.error) throw new Error(today.error.message);
    const weeks = await Promise.all(
      squads.map(async (squad) => {
        const progress = await chain.reportProgress(squad.id);
        return { squad, done: progress.find((m) => m.user_id === userId)?.total ?? 0 };
      }),
    );
    return { today: today.data, weeks, streak, health };
  }, [userId]);
  const { data, error, reload } = useLoad(load);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setNotice(undefined);
    try {
      setNotice((await action()) || undefined);
    } catch (err) {
      setNotice(errorText(err));
    }
    await reload();
    setBusy(false);
  }

  const sync = async () => {
    const result = await syncActivity();
    if (result.flagged.length) {
      return `Not saved: over 40,000 steps on ${result.flagged.join(', ')}.`;
    }
    return result.saved ? 'Synced.' : 'Health Connect has no activity to sync.';
  };

  const stepSquad = data?.weeks.find((w) => w.squad.goal_type === 'steps');
  const dailyTarget = stepSquad
    ? Math.ceil(stepSquad.squad.goal_target / 7)
    : DEFAULT_DAILY_STEPS;

  return (
    <Screen
      heroImage={photos.lifter}
      hero={
        <View style={styles.inline}>
          <Avatar name={profile?.display_name ?? '?'} highlight />
          <View style={{ flex: 1 }}>
            <Txt variant="label" color={c.onInkMuted}>
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              })}
            </Txt>
            <Txt variant="title" color={c.onInk}>
              Hi, {profile?.display_name}
            </Txt>
          </View>
        </View>
      }>
      {error && <Txt variant="error">{error}</Txt>}

      <Card>
        <Ring
          value={data?.today?.steps ?? 0}
          max={dailyTarget}
          label={`of ${dailyTarget.toLocaleString()} steps`}
        />
      </Card>

      {profile && <BodyStats profile={profile} steps={data?.today?.steps ?? 0} />}

      <View style={styles.row}>
        <Stat
          tone="primary"
          icon="flame"
          value={String(data?.streak.current_streak ?? 0)}
          label="Week streak"
        />
        <Stat
          tone="accent"
          icon="barbell"
          value={String(data?.today?.workouts ?? 0)}
          label="Workouts today"
        />
        <Stat
          tone="ink"
          icon="trophy"
          value={String(data?.streak.best_streak ?? 0)}
          label="Best streak"
        />
      </View>

      {data?.weeks.map(({ squad, done }) => (
        <Card key={squad.id}>
          <View style={styles.between}>
            <Txt variant="heading">{squad.name}</Txt>
            <Txt variant="muted">
              {timeLeft(
                Date.parse(squad.week_started_at) + squad.week_length_seconds * 1000 - Date.now(),
              )}
            </Txt>
          </View>
          <ProgressBar value={done} max={squad.goal_target} />
          <Txt variant="muted">
            {done.toLocaleString()} / {squad.goal_target.toLocaleString()} {squad.goal_type} this
            week
          </Txt>
          <Button title="Open squad" icon="arrow-forward" secondary onPress={() => router.push(`/squad/${squad.id}`)} />
        </Card>
      ))}
      {data && !data.weeks.length && (
        <Card>
          <Txt variant="muted">You are not in a squad yet.</Txt>
          <Button title="Find my squad" onPress={() => router.push('/squads')} />
        </Card>
      )}

      <Button title="Talk to coach" icon="mic" dark onPress={() => router.push('/coach')} />

      <Card>
        <Txt variant="heading">Activity</Txt>
        {data?.health === 'ready' && (
          <Button title="Sync now" secondary busy={busy} onPress={() => run(sync)} />
        )}
        {data?.health === 'needs_permission' && (
          <Button
            title="Connect Health Connect"
            secondary
            busy={busy}
            onPress={() =>
              run(async () => {
                const status = await requestHealthAccess();
                return status === 'ready' ? sync() : 'Step access was not granted.';
              })
            }
          />
        )}
        {data?.health === 'unavailable' && (
          <Txt variant="muted">
            {Platform.OS === 'web'
              ? 'Automatic step counting works in the Android app. Here you can log workouts.'
              : 'Install or update Health Connect to count steps automatically.'}
          </Txt>
        )}
        <Button
          title="Log a workout"
          secondary
          busy={busy}
          onPress={() =>
            run(async () => {
              await logWorkout();
              return 'Workout logged.';
            })
          }
        />
        {notice && <Txt variant="muted">{notice}</Txt>}
      </Card>
    </Screen>
  );
}
