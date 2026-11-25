import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from './supabase';

export interface Profile {
  id: string;
  display_name: string;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  goal_text: string | null;
  wallet_address: string | null;
}

interface SessionState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
}

const Context = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // Remember whose profile was loaded, so a new sign-in shows loading, not onboarding.
  const [loaded, setLoaded] = useState<{ userId: string; profile: Profile | null }>();
  const userId = session?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    setLoaded({ userId, profile: data });
  }, [userId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const current = loaded && loaded.userId === userId ? loaded : undefined;
  return (
    <Context.Provider
      value={{
        loading: session === undefined || (!!userId && !current),
        session: session ?? null,
        profile: current?.profile ?? null,
        refreshProfile,
      }}>
      {children}
    </Context.Provider>
  );
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('useSession must be inside SessionProvider');
  return value;
}
