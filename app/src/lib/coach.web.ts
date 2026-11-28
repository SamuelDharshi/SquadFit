import { exerciseAudio, reminderAudio } from './coach-tools';

export { coachClientTools, conversationToken, logCoachSession } from './coach-tools';

export async function playReminder(): Promise<string> {
  const { text, audio_base64 } = await reminderAudio();
  await new Audio(`data:audio/mpeg;base64,${audio_base64}`).play();
  return text;
}

export async function announceExercise(position: number): Promise<void> {
  const { audio_base64 } = await exerciseAudio(position);
  await new Audio(`data:audio/mpeg;base64,${audio_base64}`).play();
}

/** Scheduled notifications are a phone feature. */
export async function scheduleDailyReminder(): Promise<boolean> {
  return false;
}

export async function scheduleDepositReminder(_when: Date, _weekNo: number): Promise<boolean> {
  return false;
}
