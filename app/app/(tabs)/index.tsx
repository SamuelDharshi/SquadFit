import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { BodyStats } from '@/components/BodyStats';

import {
  Avatar,
  Button,
  Card,
  Choice,
  ProgressBar,
  Ring,
  Screen,
  Stat,
  Txt,
  styles,
} from '@/components/ui';
import { chain } from '@/lib/chain';
import { mySquads, useLoad } from '@/lib/data';
import { errorText, localDate, timeLeft } from '@/lib/format';
import { logWorkout, requestHealthAccess, healthStatus, syncActivity } from '@/lib/health';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { photos, useColors } from '@/theme';

const DEFAULT_DAILY_STEPS = 8000;

type HomeTab = 'today' | 'squads' | 'body';

export default function Home() {
  const c = useColors();
  const { session, profile } = useSession();
  const userId = session!.user.id;
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<HomeTab>('today');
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
  const dailyTarget = stepSquad ? Math.ceil(stepSquad.squad.goal_target / 7) : DEFAULT_DAILY_STEPS;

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

      <Choice<HomeTab>
        value={tab}
        onChange={setTab}
        options={[
          { label: 'Today', value: 'today' },
          { label: 'Squads', value: 'squads' },
          { label: 'Body', value: 'body' },
        ]}
      />

      {tab === 'today' && (
        <>
          <Card>
            <Ring
              value={data?.today?.steps ?? 0}
              max={dailyTarget}
              label={`of ${dailyTarget.toLocaleString()} steps`}
            />
          </Card>
          <View style={styles.row}>
            <Stat
              tone="primary"
              icon="flame"
              value={String(data?.streak.current_streak ?? 0)}
              label="Streak"
            />
            <Stat
              tone="accent"
              icon="barbell"
              value={String(data?.today?.workouts ?? 0)}
              label="Workouts"
            />
            <Stat
              tone="ink"
              icon="trophy"
              value={String(data?.streak.best_streak ?? 0)}
              label="Best"
            />
          </View>
          <Button title="Talk to coach" icon="mic" dark onPress={() => router.push('/coach')} />
          {data?.health === 'ready' && (
            <Button title="Sync steps" secondary busy={busy} onPress={() => run(sync)} />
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
          {data?.health === 'unavailable' && (
            <Txt variant="muted">
              {Platform.OS === 'web'
                ? 'Steps sync in the Android app.'
                : 'Install Health Connect to sync steps.'}
            </Txt>
          )}
          {notice && <Txt variant="muted">{notice}</Txt>}
        </>
      )}

      {tab === 'squads' && (
        <>
          {data?.weeks.map(({ squad, done }) => (
            <Card key={squad.id}>
              <View style={styles.between}>
                <Txt variant="heading">{squad.name}</Txt>
                <Txt variant="muted">
                  {timeLeft(
                    Date.parse(squad.week_started_at) +
                      squad.week_length_seconds * 1000 -
                      Date.now(),
                  )}
                </Txt>
              </View>
              <ProgressBar value={done} max={squad.goal_target} />
              <Txt variant="muted">
                {done.toLocaleString()} / {squad.goal_target.toLocaleString()} {squad.goal_type}
              </Txt>
              <Button
                title="Open squad"
                icon="arrow-forward"
                secondary
                onPress={() => router.push(`/squad/${squad.id}`)}
              />
            </Card>
          ))}
          {data && !data.weeks.length && (
            <Button title="Find my squad" onPress={() => router.push('/squads')} />
          )}
        </>
      )}

      {tab === 'body' && profile && <BodyStats profile={profile} steps={data?.today?.steps ?? 0} />}
    </Screen>
  );
}
