import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';

import { exerciseAudio, reminderAudio } from './coach-tools';

export { coachClientTools, conversationToken, logCoachSession } from './coach-tools';

async function play(audio_base64: string) {
  const file = new File(Paths.cache, 'coach.mp3');
  await file.write(audio_base64, { encoding: 'base64' });
  const player = createAudioPlayer(file.uri);
  player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) player.remove();
  });
  player.play();
}

/** ElevenLabs audio when there is any, otherwise the phone's own voice. */
async function say({ text, audio_base64 }: { text: string; audio_base64: string | null }) {
  if (audio_base64) return play(audio_base64);
  await Speech.stop();
  Speech.speak(text);
}

/** Speaks the user's current standing using server-side text-to-speech. */
export async function playReminder(): Promise<string> {
  const reminder = await reminderAudio();
  await say(reminder);
  return reminder.text;
}

/** The coach reads out one of today's exercises. */
export async function announceExercise(position: number): Promise<void> {
  await say(await exerciseAudio(position));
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

/** A local notification on the rest day, so the next week's deposit is not missed. */
export async function scheduleDepositReminder(when: Date, weekNo: number): Promise<boolean> {
  if (when.getTime() <= Date.now()) return false;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Coach reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  // One pending reminder per week, however often the screen is opened.
  await Notifications.scheduleNotificationAsync({
    identifier: `deposit-week-${weekNo}`,
    content: {
      title: `Week ${weekNo}`,
      body: `Deposit for week ${weekNo} to stay in the race.`,
      data: { url: '/coach?reminder=1' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      channelId: CHANNEL,
      date: when,
    },
  });
  return true;
}
