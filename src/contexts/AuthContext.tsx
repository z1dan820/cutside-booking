import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  authLoading: boolean;
  profileLoading: boolean;
  profileError: string | null;
  loading: boolean;
  isAdmin: boolean;
  isRecovery: boolean;
  signUp: (fullName: string, email: string, password: string, phone?: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  clearRecovery: () => void;
  refreshProfile: () => Promise<void>;
  verifyServerSession: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isRecovery, setIsRecovery] = useState<boolean>(false);

  // Monotonic guard preventing stale profile responses from overwriting a newer session
  const profileReqIdRef = useRef<number>(0);

  const loadProfileForUser = useCallback(async (uid: string) => {
    const reqId = ++profileReqIdRef.current;
    setProfileLoading(true);
    setProfileError(null);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, role, created_at, updated_at')
        .eq('id', uid)
        .single();

      if (reqId !== profileReqIdRef.current) return;

      if (error || !data || data.id !== uid) {
        setProfile(null);
        setProfileError(error?.message ?? 'PROFILE_FETCH_FAILED');
      } else {
        setProfile(data as Profile);
      }
    } catch (err) {
      if (reqId !== profileReqIdRef.current) return;
      setProfile(null);
      setProfileError(err instanceof Error ? err.message : 'PROFILE_FETCH_FAILED');
    } finally {
      if (reqId === profileReqIdRef.current) {
        setProfileLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const nextSession = data.session ?? null;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setAuthLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setUser(null);
        setAuthLoading(false);
      });

    // Never run synchronous Supabase queries inside onAuthStateChange callback
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecovery(false);
      }

      const nextUser = nextSession?.user ?? null;
      setSession(nextSession ?? null);
      setUser(nextUser);
      setAuthLoading(false);

      if (!nextUser) {
        profileReqIdRef.current += 1;
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const activeUserId = user?.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    if (!activeUserId) {
      profileReqIdRef.current += 1;
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return;
    }

    // Clear previous account's profile immediately before fetching the new one
    setProfile((prev) => (prev && prev.id === activeUserId ? prev : null));
    void loadProfileForUser(activeUserId);
  }, [activeUserId, loadProfileForUser]);

  const signUp = useCallback(async (fullName: string, email: string, password: string, phone?: string) => {
    if (!isSupabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          ...(phone?.trim() ? { phone: phone.trim() } : {}),
        },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw error;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    profileReqIdRef.current += 1;
    setProfile(null);
    setProfileError(null);
    setIsRecovery(false);
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!isSupabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!isSupabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setIsRecovery(false);
  }, []);

  const clearRecovery = useCallback(() => setIsRecovery(false), []);

  const refreshProfile = useCallback(async () => {
    if (!activeUserId || !isSupabaseConfigured) return;
    await loadProfileForUser(activeUserId);
  }, [activeUserId, loadProfileForUser]);

  const verifyServerSession = useCallback(async (): Promise<User | null> => {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      profileReqIdRef.current += 1;
      setSession(null);
      setUser(null);
      setProfile(null);
      return null;
    }
    return data.user;
  }, []);

  // Fail closed: require matching user ID, loaded profile, no profile error, and admin role
  const isAdmin = Boolean(
    user &&
      profile &&
      profile.id === user.id &&
      !profileError &&
      profile.role === 'admin',
  );

  const loading = authLoading || (Boolean(user) && profileLoading);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      authLoading,
      profileLoading,
      profileError,
      loading,
      isAdmin,
      isRecovery,
      signUp,
      signIn,
      signOut,
      sendPasswordReset,
      updatePassword,
      clearRecovery,
      refreshProfile,
      verifyServerSession,
    }),
    [
      session,
      user,
      profile,
      authLoading,
      profileLoading,
      profileError,
      loading,
      isAdmin,
      isRecovery,
      signUp,
      signIn,
      signOut,
      sendPasswordReset,
      updatePassword,
      clearRecovery,
      refreshProfile,
      verifyServerSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
