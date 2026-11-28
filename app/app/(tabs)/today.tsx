import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, PhotoHero, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { errorText } from '@/lib/format';
import {
  DAY_NAMES,
  completeMilestone,
  isDemo,
  loadToday,
  pointsAvailable,
  secondsLeftInDay,
  useSeasonRealtime,
} from '@/lib/milestones';
import { startDemoWeek } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import { useNow } from '@/lib/useNow';
import { photos, useColors } from '@/theme';

const clock = (s: number) =>
  s >= 3600
    ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
    : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function TodayScreen() {
  const { session, profile } = useSession();
  const userId = session!.user.id;
  const c = useColors();
  const load = useCallback(() => loadToday(userId), [userId]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage((await action()) || undefined);
    } catch (err) {
      setMessage(errorText(err));
    }
    await reload();
    setBusy(false);
  }

  if (!data) {
    return (
      <Screen>
        <Txt variant={error ? 'error' : 'muted'}>{error ?? 'Loading…'}</Txt>
      </Screen>
    );
  }

  const { week, day, exercises, done, finishers, mine, demoAllowed } = data;
  const rest = day > 5;
  const left = secondsLeftInDay(week, now);
  // The day rolled over while this screen was open.
  if (!rest && left === 0 && !busy) reload();

  return (
    <Screen>
      <PhotoHero image={photos.kickboxer} height={190} inset>
        <Txt variant="label" color={c.primary}>
          {rest ? 'Rest day' : `${DAY_NAMES[day]} · ${exercises[0]?.theme ?? ''}`}
        </Txt>
        <Txt variant="title">{rest ? 'Results day' : "Today's five"}</Txt>
        {!rest && <Txt variant="muted">Next day in {clock(left)}</Txt>}
      </PhotoHero>

      {isDemo(week) && (
        <Txt variant="warning">
          Demo week: shorter targets. Runs are timed, not verified.
        </Txt>
      )}

      {!profile?.wallet_address && !rest && (
        <Card tone="soft">
          <Txt>Connect a Solana wallet before finishing: your position is recorded to it.</Txt>
          <Button title="Connect wallet" icon="wallet" onPress={() => router.push('/profile')} />
        </Card>
      )}

      {rest ? (
        <Card>
          <Txt>No milestone today. See who takes the {Number(week.prize_amount)} USDC prize.</Txt>
          <Button title="Weekly results" icon="trophy" onPress={() => router.push('/results')} />
        </Card>
      ) : (
        <>
          <View style={styles.row}>
            <Card style={{ flex: 1 }}>
              <Txt variant="display">{finishers.length}</Txt>
              <Txt variant="label">Finished so far</Txt>
            </Card>
            <Card tone="primary" style={{ flex: 1 }}>
              <Txt variant="display">{mine ? mine.points : pointsAvailable(finishers.length)}</Txt>
              <Txt variant="label" color="#FFFFFF">
                {mine ? 'Your points' : 'Points available'}
              </Txt>
            </Card>
          </View>

          {exercises.map((e) => {
            const complete = done.has(e.position);
            return (
              <Pressable
                key={e.position}
                accessibilityRole="button"
                accessibilityState={{ checked: complete, disabled: complete || !!mine }}
                disabled={complete || !!mine}
                onPress={() => router.push(`/exercise/${e.position}`)}>
                <Card>
                  <View style={styles.inline}>
                    <Ionicons
                      name={complete ? 'checkmark-circle' : 'ellipse-outline'}
                      size={30}
                      color={complete ? c.primary : c.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Txt variant="heading">{e.name}</Txt>
                      <Txt variant="muted">
                        {e.kind === 'run'
                          ? 'Run or jog'
                          : e.kind === 'hold'
                            ? 'Timed hold'
                            : 'Self-counted reps'}
                      </Txt>
                    </View>
                    {!complete && !mine && (
                      <Ionicons name="chevron-forward" size={22} color={c.muted} />
                    )}
                  </View>
                </Card>
              </Pressable>
            );
          })}

          {mine ? (
            <Card tone="soft">
              <Txt variant="heading">
                You finished #{mine.finish_rank} · {mine.points} points
              </Txt>
              <Txt variant="muted">Come back tomorrow. One milestone a day.</Txt>
            </Card>
          ) : done.size < 5 ? (
            <Txt variant="muted" style={{ textAlign: 'center' }}>
              Tap an exercise to start · {done.size} of 5 done
            </Txt>
          ) : (
            <Button
              title="Finish milestone"
              icon="flag"
              busy={busy}
              onPress={() =>
                run(async () => {
                  const result = await completeMilestone();
                  return `Recorded on Solana: #${result.finish_rank}, ${result.points} points.`;
                })
              }
            />
          )}
        </>
      )}

      {message && <Txt>{message}</Txt>}
      {/* Hidden while a demo week is running, so nobody restarts it by accident. */}
      {demoAllowed && (!isDemo(week) || rest) && (
        <Button
          title="Start demo week"
          secondary
          busy={busy}
          onPress={() =>
            run(async () => {
              await startDemoWeek();
              return 'Demo week started. 3 minutes per day.';
            })
          }
        />
      )}
    </Screen>
  );
}
