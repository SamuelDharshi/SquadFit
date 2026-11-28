import { requestRecordingPermissionsAsync } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { PlanView, type StoredPlan } from '@/components/PlanView';
import { Button, Card, PhotoHero, Screen, Txt } from '@/components/ui';
import { coachClientTools, conversationToken, logCoachSession, playReminder, scheduleDailyReminder } from '@/lib/coach';
import { useLoad } from '@/lib/data';
import { errorText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useConversation } from '@/lib/voice';
import { photos } from '@/theme';

export default function Coach() {
  const userId = useSession().session!.user.id;
  const params = useLocalSearchParams<{ plan?: string; reminder?: string }>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [starting, setStarting] = useState(false);

  const loadPlan = useCallback(async () => {
    let query = supabase.from('workout_plans').select('id, title, plan_json');
    if (params.plan) query = query.eq('id', params.plan);
    const { data, error } = await query.order('created_at', { ascending: false }).limit(1);
    if (error) throw new Error(error.message);
    return (data[0] as StoredPlan | undefined) ?? null;
  }, [params.plan]);
  const { data: plan } = useLoad(loadPlan);
  const planRef = useRef(plan);
  planRef.current = plan;

  const startedAt = useRef(0);
  const conversation = useConversation({
    clientTools: coachClientTools,
    onConnect: () => {
      setStarting(false);
      logCoachSession(userId, planRef.current ? `Session: ${planRef.current.title}` : 'Check-in');
    },
    onDisconnect: () => {
      setStarting(false);
      // Hung up within seconds, and not by us: the service refused the call.
      if (startedAt.current && Date.now() - startedAt.current < 10_000) {
        setError('The voice coach is not available right now. Try "Hear where I stand" below.');
      }
      startedAt.current = 0;
    },
    onError: (message: string) => {
      setStarting(false);
      setError(message);
    },
  });
  const connected = conversation.status === 'connected';

  // Tell the agent which plan was picked once the call is up.
  const { sendContextualUpdate } = conversation;
  useEffect(() => {
    if (connected && planRef.current) {
      sendContextualUpdate(
        `The user wants to follow this plan today: ${JSON.stringify(planRef.current.plan_json)}`,
      );
    }
  }, [connected, sendContextualUpdate]);

  const speakReminder = useCallback(async () => {
    setError(undefined);
    try {
      setNotice(await playReminder());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    if (params.reminder) speakReminder();
  }, [params.reminder, speakReminder]);

  async function start() {
    setError(undefined);
    setStarting(true);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) throw new Error('The coach needs microphone access to hear you.');
      startedAt.current = Date.now();
      conversation.startSession({
        conversationToken: await conversationToken(),
        connectionType: 'webrtc',
      });
    } catch (err) {
      setStarting(false);
      setError(errorText(err));
    }
  }

  return (
    <Screen>
      <PhotoHero image={photos.kickboxer} height={230} inset>
        <Txt variant="title">No excuses</Txt>
        <Txt variant="muted">Your coach knows your numbers.</Txt>
      </PhotoHero>
      <Card>
        <Txt variant="heading">Voice coach</Txt>
        <Txt variant="muted">
          {connected
            ? conversation.isSpeaking
              ? 'Coach is speaking…'
              : 'Listening…'
            : 'Ask how many steps you have, how your squad is doing, or run a workout.'}
        </Txt>
        {connected ? (
          <Button
            title="End session"
            onPress={() => {
              startedAt.current = 0;
              conversation.endSession();
            }}
          />
        ) : (
          <Button title="Talk to coach" onPress={start} busy={starting} />
        )}
        {error && <Txt variant="error">{error}</Txt>}
      </Card>

      <Card>
        <Txt variant="heading">Reminders</Txt>
        <Button title="Hear where I stand" secondary onPress={speakReminder} />
        <Button
          title="Remind me daily at 7 pm"
          secondary
          onPress={async () => {
            const ok = await scheduleDailyReminder();
            setNotice(ok ? 'Daily reminder set.' : Platform.OS === 'web'
                ? 'Daily reminders work in the phone app only.'
                : 'Notifications are turned off for SquadFit.');
          }}
        />
        {notice && <Txt variant="muted">{notice}</Txt>}
      </Card>

      {plan && <PlanView plan={plan} />}
      <Button title="Import a plan from a link" secondary onPress={() => router.push('/import-plan')} />
    </Screen>
  );
}
