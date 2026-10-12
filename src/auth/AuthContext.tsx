import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { clearPrivateClientData } from '../services/localStore';
import { getSupabase } from '../services/supabaseClient';
import { AuthScreen } from '../components/AuthScreen';

type AuthContextValue = {
  user: User;
  session: Session;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth poza AuthGate');
  return value;
}

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [configError, setConfigError] = useState('');
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getSupabase().then(async (supabase) => {
      if (!supabase) {
        if (!cancelled) {
          setConfigError('Logowanie nie jest skonfigurowane. Dodaj SUPABASE_URL i SUPABASE_ANON_KEY.');
          setReady(true);
        }
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        setSession(data.session);
        setReady(true);
      }
      const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
        if (event === 'PASSWORD_RECOVERY') setRecovery(true);
        setSession(next);
      });
      unsubscribe = () => sub.subscription.unsubscribe();
      if (cancelled) unsubscribe();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const value = useMemo<AuthContextValue | null>(() => {
    if (!session?.user) return null;
    return {
      user: session.user,
      session,
      signOut: async () => {
        const supabase = await getSupabase();
        clearPrivateClientData();
        await supabase?.auth.signOut();
        setSession(null);
      },
    };
  }, [session]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdfcfb] text-[#8c857d]">
        Ładowanie…
      </div>
    );
  }

  if (configError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdfcfb] px-6 text-center text-sm text-[#8c857d]">
        {configError}
      </div>
    );
  }

  if (!value || recovery) {
    return (
      <AuthScreen
        recovery={recovery}
        onReady={() => setRecovery(false)}
      />
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
