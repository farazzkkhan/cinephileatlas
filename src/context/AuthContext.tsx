import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface UserProfile {
  id: string;
  username: string | null;
  display_name?: string | null;
  avatar_url: string | null;
  home_city: string | null;
  xp: number;
  is_admin?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isSupabaseReady: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  updateProfileState: (nextProfile: UserProfile) => void;
  updateProfileLocally: (patch: Partial<UserProfile>) => void;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  // Prevents stale in-flight profile fetches from overwriting a freshly saved profile
  const profileSeqRef = useRef(0);

  const fetchOrCreateProfile = useCallback(
    async (authUser: User): Promise<UserProfile | null> => {
      if (!supabase) return null;

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (!error && data) {
        return data as UserProfile;
      }

      const meta = authUser.user_metadata ?? {};
      const fallbackDisplayName =
        (typeof meta.full_name === 'string' && meta.full_name) ||
        (typeof meta.name === 'string' && meta.name) ||
        'Cinephile Explorer';
      const fallbackAvatar =
        (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
        (typeof meta.picture === 'string' && meta.picture) ||
        null;

      const initialRow: UserProfile = {
        id: authUser.id,
        username: null,
        display_name: fallbackDisplayName,
        avatar_url: fallbackAvatar,
        home_city: null,
        xp: 0,
      };

      const { data: inserted, error: insertError } = await supabase
        .from('profiles')
        .upsert(initialRow, { onConflict: 'id' })
        .select('*')
        .maybeSingle();

      if (!insertError && inserted) {
        return inserted as UserProfile;
      }

      return initialRow;
    },
    []
  );

  const updateProfileState = useCallback((nextProfile: UserProfile) => {
    profileSeqRef.current += 1;
    setProfile(nextProfile);
  }, []);

  const updateProfileLocally = useCallback((patch: Partial<UserProfile>) => {
    profileSeqRef.current += 1;
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    if (!supabase || !user) return null;
    const seq = ++profileSeqRef.current;
    const loaded = await fetchOrCreateProfile(user);
    if (seq === profileSeqRef.current && loaded) {
      setProfile(loaded);
    }
    return loaded;
  }, [user, fetchOrCreateProfile]);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let active = true;

    const loadSessionProfile = async (nextSession: Session | null) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user) {
        const seq = ++profileSeqRef.current;
        const loadedProfile = await fetchOrCreateProfile(nextSession.user);
        if (active && seq === profileSeqRef.current) {
          setProfile(loadedProfile);
        }
      } else {
        profileSeqRef.current += 1;
        setProfile(null);
      }
      if (active) setIsLoading(false);
    };

    supabase.auth.getSession().then(({ data }) => {
      void loadSessionProfile(data.session ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (
        event === 'SIGNED_IN' &&
        typeof window !== 'undefined' &&
        window.location.href.endsWith('#') &&
        !window.location.hash.includes('access_token=')
      ) {
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search
        );
      }
      void loadSessionProfile(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (!supabase) {
      setAuthError(
        'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) to .env.local to enable Google sign-in.'
      );
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      setAuthError(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (!supabase) return;
    profileSeqRef.current += 1;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        isLoading,
        isSupabaseReady: isSupabaseConfigured,
        authError,
        signInWithGoogle,
        signOut,
        refreshProfile,
        updateProfileState,
        updateProfileLocally,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
