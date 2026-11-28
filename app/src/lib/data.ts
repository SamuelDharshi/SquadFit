/** Read-only squad queries. Writes that involve stakes go through ChainService. */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { chain, type MemberProgress, type SettlementSummary, type Squad, type Streak } from './chain';
import { errorText } from './format';
import { supabase } from './supabase';

/** Loads on every screen focus. `reload` can be called after an action. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(undefined);
    } catch (err) {
      setError(errorText(err));
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { data, error, reload };
}

export async function mySquads(): Promise<Squad[]> {
  const { data, error } = await supabase.from('squads').select('*').order('created_at');
  if (error) throw new Error(error.message);
  return data;
}

export interface SquadDetail {
  squad: Squad;
  members: (MemberProgress & { streak: Streak })[];
  pledged: Set<string>;
  vouches: { voucher_id: string; member_id: string; amount: number; tx_signature: string | null }[];
  pledgeTx: Map<string, string>;
  lastSettlement: {
    week: number;
    result: SettlementSummary;
    tx_signature: string | null;
  } | null;
  /** Signature per member who has claimed the last settled week. */
  claims: Map<string, string>;
}

export async function squadDetail(squadId: string): Promise<SquadDetail> {
  const { data: squad, error } = await supabase
    .from('squads')
    .select('*')
    .eq('id', squadId)
    .single();
  if (error) throw new Error(error.message);

  const week = { squad_id: squadId, week: squad.current_week };
  const [progress, pledges, vouches, settlement] = await Promise.all([
    chain.reportProgress(squadId),
    supabase.from('pledges').select('user_id, tx_signature').match(week),
    supabase.from('vouches').select('voucher_id, member_id, amount, tx_signature').match(week),
    supabase
      .from('settlements')
      .select('week, result, tx_signature')
      .eq('squad_id', squadId)
      .order('week', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const queryError = pledges.error ?? vouches.error ?? settlement.error;
  if (queryError) throw new Error(queryError.message);

  const claimed = await supabase
    .from('squad_claims')
    .select('user_id, tx_signature')
    .match({ squad_id: squadId, week: settlement.data?.week ?? 0 });

  const members = await Promise.all(
    progress.map(async (m) => ({ ...m, streak: await chain.getStreak(m.user_id) })),
  );
  return {
    squad,
    members,
    pledged: new Set(pledges.data!.map((p) => p.user_id)),
    vouches: vouches.data!.map((v) => ({ ...v, amount: Number(v.amount) })),
    pledgeTx: new Map(pledges.data!.map((p) => [p.user_id, p.tx_signature])),
    lastSettlement: settlement.data,
    claims: new Map((claimed.data ?? []).map((c) => [c.user_id, c.tx_signature])),
  };
}

/** Calls `onChange` whenever anything in the squad changes (Supabase Realtime). */
export function useSquadRealtime(squadId: string, onChange: () => void) {
  useEffect(() => {
    const channel = supabase
      .channel(`squad:${squadId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'squad_pings', filter: `squad_id=eq.${squadId}` },
        onChange,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [squadId, onChange]);
}

export const inviteLink = (code: string) => `squadfit://squad/join?code=${code}`;
