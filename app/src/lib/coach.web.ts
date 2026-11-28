import { exerciseAudio, reminderAudio } from './coach-tools';

export { coachClientTools, conversationToken, logCoachSession } from './coach-tools';

/** ElevenLabs audio when there is any, otherwise the browser's own voice. */
async function say({ text, audio_base64 }: { text: string; audio_base64: string | null }) {
  if (audio_base64) {
    await new Audio(`data:audio/mpeg;base64,${audio_base64}`).play();
    return;
  }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

export async function playReminder(): Promise<string> {
  const reminder = await reminderAudio();
  await say(reminder);
  return reminder.text;
}

export async function announceExercise(position: number): Promise<void> {
  await say(await exerciseAudio(position));
}

/** Scheduled notifications are a phone feature. */
export async function scheduleDailyReminder(): Promise<boolean> {
  return false;
}

export async function scheduleDepositReminder(_when: Date, _weekNo: number): Promise<boolean> {
  return false;
}
