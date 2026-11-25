import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';

import { localDate } from './format';
import { callFunction, supabase } from './supabase';

const tool = <T>(name: string, extra: Record<string, unknown> = {}) =>
  callFunction<T>('coach-tools', { tool: name, today: localDate(), ...extra });

/** Client tools: the names must match the tools configured on the ElevenLabs agent. */
export const coachClientTools = {
  get_my_steps_today: async () => JSON.stringify(await tool('get_my_steps_today')),
  get_squad_status: async () => JSON.stringify(await tool('get_squad_status')),
  get_next_workout: async () => JSON.stringify(await tool('get_next_workout')),
};

export const conversationToken = async () =>
  (await tool<{ token: string }>('conversation_token')).token;

export async function logCoachSession(userId: string, summary: string) {
  await supabase.from('coach_sessions').insert({ user_id: userId, summary });
}

/** Speaks the user's current standing using server-side text-to-speech. */
export async function playReminder(): Promise<string> {
  const { text, audio_base64 } = await tool<{ text: string; audio_base64: string }>(
    'reminder_audio',
  );
  const file = new File(Paths.cache, 'reminder.mp3');
  await file.write(audio_base64, { encoding: 'base64' });
  const player = createAudioPlayer(file.uri);
  player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) player.remove();
  });
  player.play();
  return text;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const CHANNEL = 'coach';

/** A daily local notification. Tapping it opens the coach, which plays the audio. */
export async function scheduleDailyReminder(hour = 19): Promise<boolean> {
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Coach reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Your coach is checking in',
      body: 'Tap to hear where you stand this week.',
      data: { url: '/coach?reminder=1' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      channelId: CHANNEL,
      hour,
      minute: 0,
    },
  });
  return true;
}
