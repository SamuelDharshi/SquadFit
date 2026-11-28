import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, PhotoHero, Screen, Txt, styles } from '@/components/ui';
import { playReminder, scheduleDepositReminder } from '@/lib/coach';
import { useLoad } from '@/lib/data';
import { errorText } from '@/lib/format';
import { moveFor } from '@/lib/reps';
import { useSession } from '@/lib/session';
import {
  DAY_NAMES,
  clock,
  completeMilestone,
  difficulty,
  isShortWeek,
  loadToday,
  secondsToNextDay,
  secondsUntil,
  useSeasonRealtime,
} from '@/lib/team';
import { useNow } from '@/lib/useNow';
import { photos, useColors } from '@/theme';

export default function TodayScreen() {
  const userId = useSession().session!.user.id;
  const c = useColors();
  const load = useCallback(() => loadToday(userId), [userId]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  // On the rest day, remind about next week's deposit while it is still open.
  const upcoming = data && data.day > 5 && !data.view.upcomingDeposit ? data.view.upcoming : null;
  const remindAt = upcoming
    ? new Date(Date.parse(upcoming.starts_at) - upcoming.day_seconds * 250)
    : null;
  const remindWeek = upcoming?.week_no;
  const remindTime = remindAt?.getTime();
  useEffect(() => {
    if (remindTime && remindWeek) {
      scheduleDepositReminder(new Date(remindTime), remindWeek).catch(() => {});
    }
  }, [remindTime, remindWeek]);

  if (!data) {
    return (
      <Screen>
        <Txt variant={error ? 'error' : 'muted'}>{error ?? 'Loading…'}</Txt>
      </Screen>
    );
  }

  const { week, day, exercises, done, view } = data;
  const racing = day >= 0 && day <= 5;
  const left = secondsToNextDay(week, now);
  // The day rolled over while this screen was open.
  if (racing && left === 0 && !busy) reload();

  const finished = view.members.filter((m) => m.finishedToday).length;
  const me = view.members.find((m) => m.user_id === userId);
  const racers = view.depositors >= 5;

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

  const finish = () =>
    run(async () => {
      const result = await completeMilestone();
      const extra = result.bonus ? `, ${result.bonus} of them bonus` : '';
      return `Recorded on Solana: #${result.finish_rank}, ${result.points} points${extra}.`;
    });

  return (
    <Screen>
      <PhotoHero image={photos.kickboxer} height={190} inset>
        <Txt variant="label" color={c.primary}>
          Week {week.week_no} · {difficulty(week)}
        </Txt>
        <Txt variant="title">{racing ? "Today's five" : day < 0 ? 'Get ready' : 'Results day'}</Txt>
        <Txt variant="muted">
          {racing
            ? `${DAY_NAMES[day]} · ${exercises[0]?.theme ?? ''} · next day in ${clock(left)}`
            : day < 0
              ? `Starts in ${clock(secondsUntil(week.starts_at, now))}`
              : 'No milestone today.'}
        </Txt>
      </PhotoHero>
      {isShortWeek(week) && <Txt variant="warning">Short week: reduced targets, runs are timed.</Txt>}

      {upcoming && (
        <Card tone="primary">
          <Txt variant="heading" color="#FFFFFF">
            Deposit for week {upcoming.week_no} to stay in the race.
          </Txt>
          <Txt color="#FFFFFF">Closes in {clock(secondsUntil(upcoming.starts_at, now))}.</Txt>
          <Button title="Deposit" dark onPress={() => router.push('/team')} />
          <Button
            title="Hear it from the coach"
            icon="volume-high"
            secondary
            busy={busy}
            onPress={() => run(async () => void (await playReminder()))}
          />
        </Card>
      )}

      {day > 5 && (
        <Button title="Results and prizes" icon="trophy" onPress={() => router.push('/results')} />
      )}

      {!view.team || (racing && !me?.deposited) || day < 0 ? (
        <Card tone="soft">
          <Txt>
            {!view.team
              ? 'Join a team to race.'
              : day < 0
                ? me?.deposited
                  ? 'Your deposit is in. See you at the start.'
                  : 'Deposit before the week starts to score.'
                : 'No deposit this week, so no points.'}
          </Txt>
          <Button title="Go to team" icon="people" onPress={() => router.push('/team')} />
        </Card>
      ) : null}

      {racing && me?.deposited && !racers && (
        <Card tone="soft">
          <Txt>
            Only {view.depositors} deposited. A team needs 5 to race; deposits are refunded on the
            rest day.
          </Txt>
        </Card>
      )}

      {racing && me?.deposited && racers && (
        <>
          <View style={styles.row}>
            <Card style={{ flex: 1 }}>
              <Txt variant="display">{finished}</Txt>
              <Txt variant="label">Teammates done</Txt>
            </Card>
            <Card tone="primary" style={{ flex: 1 }}>
              <Txt variant="display" color="#FFFFFF">
                {Math.max(0, 5 - finished)}
              </Txt>
              <Txt variant="label" color="#FFFFFF">
                {me.finishedToday ? 'Points still open' : 'Points available'}
              </Txt>
            </Card>
          </View>

          {exercises.map((e) => {
            const complete = done.has(e.position);
            return (
              <Pressable
                key={e.position}
                accessibilityRole="button"
                accessibilityState={{ checked: complete, disabled: complete }}
                disabled={complete || me.finishedToday}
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
                            : moveFor(e.name)
                              ? 'Camera counts'
                              : 'Self-counted reps'}
                      </Txt>
                    </View>
                    {!complete && <Ionicons name="chevron-forward" size={22} color={c.muted} />}
                  </View>
                </Card>
              </Pressable>
            );
          })}

          {me.finishedToday ? (
            <Card tone="soft">
              <Txt variant="heading">Done for today</Txt>
              <Txt variant="muted">Finish all six days for 2 extra points.</Txt>
            </Card>
          ) : done.size < 5 ? (
            <Txt variant="muted" style={{ textAlign: 'center' }}>
              Tap an exercise to start · {done.size} of 5 done
            </Txt>
          ) : (
            <Button title="Finish milestone" icon="flag" busy={busy} onPress={finish} />
          )}
        </>
      )}
      {message && <Txt>{message}</Txt>}
    </Screen>
  );
}
