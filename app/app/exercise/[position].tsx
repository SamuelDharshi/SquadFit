import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { CameraReps } from '@/components/CameraReps';
import { Button, Card, Ring, Screen, Txt } from '@/components/ui';
import { announceExercise } from '@/lib/coach';
import { useLoad } from '@/lib/data';
import { errorText } from '@/lib/format';
import { readTodaysRuns } from '@/lib/health';
import { moveFor } from '@/lib/reps';
import {
  finishExercise,
  loadToday,
  startExercise,
  targetFor,
  type Exercise,
  type Week,
} from '@/lib/team';
import { useSession } from '@/lib/session';
import { useNow } from '@/lib/useNow';

function Player({ exercise, week }: { exercise: Exercise; week: Week }) {
  const target = targetFor(exercise, week);
  const move = target.mode === 'reps' ? moveFor(exercise.name) : null;
  const [startedAt, setStartedAt] = useState<number>();
  const [reps, setReps] = useState(0);
  const [run, setRun] = useState<{ meters: number; seconds: number }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const now = useNow(250);

  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;

  const reset = useCallback((why?: string) => {
    setStartedAt(undefined);
    setReps(0);
    if (why) setMessage(why);
  }, []);

  // A hold only counts if the app stays open for the whole of it.
  useEffect(() => {
    if (target.mode !== 'timer' || !startedAt) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') reset('The timer stopped because you left the app. Start again.');
    });
    return () => sub.remove();
  }, [target.mode, startedAt, reset]);

  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch (err) {
      setMessage(errorText(err));
    }
    setBusy(false);
  }

  const start = () =>
    attempt(async () => {
      await startExercise(exercise.position);
      setStartedAt(Date.now());
    });

  const finish = (proof: Record<string, unknown>) =>
    attempt(async () => {
      await finishExercise(exercise.position, proof);
      router.back();
    });

  const checkRun = () =>
    attempt(async () => {
      const found = await readTodaysRuns();
      setRun(found);
      await startExercise(exercise.position);
      await finishExercise(exercise.position, { source: 'health_connect', ...found });
      router.back();
    });

  const speak = (
    <Button
      title="Coach, read it out"
      icon="volume-high"
      secondary
      onPress={() => attempt(() => announceExercise(exercise.position))}
    />
  );

  return (
    <>
      <Txt variant="title">{exercise.name}</Txt>

      {target.mode === 'timer' && (
        <>
          <Ring
            value={Math.max(0, target.seconds - elapsed)}
            max={target.seconds}
            label={startedAt ? 'seconds left' : 'seconds'}
          />
          {!startedAt ? (
            <Button title="Start timer" icon="play" busy={busy} onPress={start} />
          ) : (
            <Button
              title={elapsed >= target.seconds ? 'Done' : 'Keep going'}
              busy={busy}
              disabled={elapsed < target.seconds}
              // The small wait covers the gap between the server's start time and ours.
              onPress={() => finish({ source: 'timer', seconds: elapsed })}
            />
          )}
          <Txt variant="muted">Keep the app open until the timer ends.</Txt>
        </>
      )}

      {target.mode === 'reps' && move && (
        <>
          {!startedAt ? (
            <>
              <Txt variant="muted">{target.reps} reps, counted by your front camera.</Txt>
              <Button title="Start camera" icon="camera" busy={busy} onPress={start} />
            </>
          ) : (
            <CameraReps
              move={move}
              target={target.reps}
              secondsLeft={Math.max(0, target.minSeconds - elapsed)}
              busy={busy}
              onDone={(counted) => finish({ source: 'camera', reps: counted })}
            />
          )}
        </>
      )}

      {target.mode === 'reps' && !move && (
        <>
          <Ring value={reps} max={target.reps} label={`of ${target.reps} reps`} />
          {!startedAt ? (
            <Button title="Start" icon="play" busy={busy} onPress={start} />
          ) : (
            <>
              <Button
                title="Count one rep"
                icon="add"
                disabled={reps >= target.reps}
                onPress={() => setReps((r) => Math.min(target.reps, r + 1))}
              />
              <Button
                title={
                  elapsed < target.minSeconds
                    ? `Done in ${target.minSeconds - elapsed}s at the earliest`
                    : 'Done'
                }
                dark
                busy={busy}
                disabled={reps < target.reps || elapsed < target.minSeconds}
                onPress={() => finish({ source: 'self_reported', reps })}
              />
            </>
          )}
          <Txt variant="muted">Reps are self-reported, with at least 2 seconds per rep.</Txt>
        </>
      )}

      {target.mode === 'health' && (
        <Card>
          <Txt>
            Record a run or jog with any app that writes to Health Connect
            {target.meters ? `, at least ${target.meters / 1000} km` : ''}
            {target.seconds ? `, at least ${Math.round(target.seconds / 60)} minutes` : ''}.
          </Txt>
          {run && (
            <Txt variant="muted">
              Found today: {(run.meters / 1000).toFixed(2)} km, {Math.round(run.seconds / 60)} min
            </Txt>
          )}
          <Button title="Check Health Connect" icon="fitness" busy={busy} onPress={checkRun} />
          {Platform.OS === 'web' && (
            <Txt variant="warning">Runs can only be verified in the Android app.</Txt>
          )}
        </Card>
      )}

      {speak}
      {message && <Txt variant="error">{message}</Txt>}
    </>
  );
}

export default function ExerciseScreen() {
  const position = Number(useLocalSearchParams<{ position: string }>().position);
  const userId = useSession().session!.user.id;
  const load = useCallback(() => loadToday(userId), [userId]);
  const { data, error } = useLoad(load);
  const exercise = data?.exercises.find((e) => e.position === position);

  return (
    <Screen>
      {exercise && data ? (
        <Player exercise={exercise} week={data.week} />
      ) : (
        <Txt variant={error ? 'error' : 'muted'}>
          {error ?? (data ? 'There is no exercise to do right now.' : 'Loading…')}
        </Txt>
      )}
    </Screen>
  );
}
