/** The parts of the coach that work on every platform. */
import { localDate } from './format';
import { callFunction, supabase } from './supabase';

export const coachTool = <T>(name: string, extra: Record<string, unknown> = {}) =>
  callFunction<T>('coach-tools', { tool: name, today: localDate(), ...extra });

/** Client tools: the names must match the tools configured on the ElevenLabs agent. */
export const coachClientTools = {
  get_my_steps_today: async () => JSON.stringify(await coachTool('get_my_steps_today')),
  get_squad_status: async () => JSON.stringify(await coachTool('get_squad_status')),
  get_next_workout: async () => JSON.stringify(await coachTool('get_next_workout')),
};

export const conversationToken = async () =>
  (await coachTool<{ token: string }>('conversation_token')).token;

export async function logCoachSession(userId: string, summary: string) {
  await supabase.from('coach_sessions').insert({ user_id: userId, summary });
}

export const exerciseAudio = (position: number) =>
  coachTool<{ text: string; audio_base64: string | null }>('exercise_audio', { position });

export const reminderAudio = () =>
  coachTool<{ text: string; audio_base64: string | null }>('reminder_audio');
