import { reminderAudio } from './coach-tools';

export { coachClientTools, conversationToken, logCoachSession } from './coach-tools';

export async function playReminder(): Promise<string> {
  const { text, audio_base64 } = await reminderAudio();
  await new Audio(`data:audio/mpeg;base64,${audio_base64}`).play();
  return text;
}

/** Scheduled notifications are a phone feature. */
export async function scheduleDailyReminder(): Promise<boolean> {
  return false;
}
