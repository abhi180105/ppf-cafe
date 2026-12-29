import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/services/supabase';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isOwner: boolean;
  loading: boolean;
  isMockMode: boolean;
  signIn: (email: string, password: string) => Promise<{ error: { message: string } | null }>;
  signOut: () => Promise<void>;
  refreshOwnerStatus: () => Promise<void>;
}

const MOCK_AUTH_STORAGE_KEY = 'ppf_admin_mock_session';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function createMockOwnerUser(email: string): User {
  const nowIso = new Date().toISOString();
  const normalizedEmail = email.trim().toLowerCase();

  return {
    id: 'owner-1',
    email: normalizedEmail,
    app_metadata: { role: 'owner' },
    user_metadata: { name: 'Cafe Owner' },
    aud: 'authenticated',
    created_at: nowIso,
  } as unknown as User;
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshOwnerStatus = useCallback(async (targetUser?: User | null, accessTokenOverride?: string) => {
    if (ADMIN_UI_MOCK_MODE) {
      return;
    }
    const effectiveUser = targetUser !== undefined ? targetUser : user;
    if (!effectiveUser) {
      setIsOwner(false);
      return;
    }
    try {
      let token = accessTokenOverride;
      if (!token) {
        const { data: { session: activeSession } } = await supabase.auth.getSession();
        token = activeSession?.access_token;
      }
      if (!token) {
        setIsOwner(false);
        return;
      }
      const response = await fetch('/.netlify/functions/staff/verify-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setIsOwner(Boolean(data.success && data.data?.staff));
      } else {
        setIsOwner(false);
      }
    } catch (error) {
      console.error('Failed to verify owner session:', error);
      setIsOwner(false);
    }
  }, [user]);

  useEffect(() => {
    let mounted = true;

    if (ADMIN_UI_MOCK_MODE) {
      try {
        const saved = localStorage.getItem(MOCK_AUTH_STORAGE_KEY);
        if (saved && mounted) {
          const parsed = JSON.parse(saved) as { email: string };
          if (parsed?.email) {
            setUser(createMockOwnerUser(parsed.email));
            setIsOwner(true);
          }
        }
      } catch {
        localStorage.removeItem(MOCK_AUTH_STORAGE_KEY);
      } finally {
        if (mounted) setLoading(false);
      }
      return () => {
        mounted = false;
      };
    }

    const initAuth = async () => {
      try {
        const { data: { session: activeSession } } = await supabase.auth.getSession();
        if (!mounted) return;
        setSession(activeSession);
        setUser(activeSession?.user ?? null);
        if (activeSession?.user) {
          await refreshOwnerStatus(activeSession.user, activeSession.access_token);
        }
      } catch (error) {
        console.error('Failed to restore auth session:', error);
        if (mounted) {
          setSession(null);
          setUser(null);
          setIsOwner(false);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, activeSession) => {
      if (!mounted) return;
      setSession(activeSession);
      setUser(activeSession?.user ?? null);
      if (activeSession?.user) {
        await refreshOwnerStatus(activeSession.user);
      } else {
        setIsOwner(false);
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
    // Run auth initialization once on mount; refreshOwnerStatus is invoked explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = async (email: string, password: string) => {
    if (ADMIN_UI_MOCK_MODE) {
      const trimmedEmail = email.trim().toLowerCase();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        return { error: { message: 'Please enter a valid email address.' } };
      }
      if (!password || password.length < 6) {
        return { error: { message: 'Password must be at least 6 characters.' } };
      }
      localStorage.setItem(MOCK_AUTH_STORAGE_KEY, JSON.stringify({ email: trimmedEmail }));
      setUser(createMockOwnerUser(trimmedEmail));
      setIsOwner(true);
      return { error: null };
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error && data.session && data.user) {
      setSession(data.session);
      setUser(data.user);
      await refreshOwnerStatus(data.user, data.session.access_token);
    }
    return { error };
  };

  const signOut = async () => {
    if (ADMIN_UI_MOCK_MODE) {
      localStorage.removeItem(MOCK_AUTH_STORAGE_KEY);
      setUser(null);
      setSession(null);
      setIsOwner(false);
      return;
    }
    await supabase.auth.signOut();
    setIsOwner(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isOwner,
        loading,
        isMockMode: ADMIN_UI_MOCK_MODE,
        signIn,
        signOut,
        refreshOwnerStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
