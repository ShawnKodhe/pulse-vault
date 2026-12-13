import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { User } from '../types';

const CACHED_USER_KEY = 'pulsevault-auth-user';

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null) {
  try {
    if (user) localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(CACHED_USER_KEY);
  } catch {
    // localStorage may be unavailable; offline auth is best-effort.
  }
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  logout: () => Promise<void>;
  updateUser: (data: Partial<User>) => void;
}

async function fetchProfile(userId: string): Promise<User | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (error) return null;
  return data as User;
}

function fallbackUser(user: { id: string; email?: string | null; user_metadata?: any }): User {
  const meta = user.user_metadata || {};
  return {
    id: user.id,
    email: user.email || '',
    username: meta.username || user.email?.split('@')[0] || 'user',
  };
}

let authListenerRegistered = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  init: async () => {
    set({ isLoading: true });

    let session: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session'] = null;
    try {
      const result = await supabase.auth.getSession();
      session = result.data.session;
    } catch {
      // Offline or auth endpoint unreachable; fall back to the cached user below.
    }

    if (session?.user) {
      const cached = readCachedUser();
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;

      if (offline && cached?.id === session.user.id) {
        set({ user: cached, isAuthenticated: true, isLoading: false });
      } else {
        const profile = await fetchProfile(session.user.id);
        const user = profile ?? fallbackUser(session.user);
        writeCachedUser(user);
        set({ user, isAuthenticated: true, isLoading: false });
      }
    } else {
      // Allow local playback to keep working without internet. This is only a
      // UI/profile cache; Supabase RLS still protects every remote request.
      const cachedUser = typeof navigator !== 'undefined' && !navigator.onLine ? readCachedUser() : null;
      if (cachedUser) {
        set({ user: cachedUser, isAuthenticated: true, isLoading: false });
      } else {
        set({ user: null, isAuthenticated: false, isLoading: false });
      }
    }

    // Keep in sync (login/logout in other tabs, token refresh).
    // Important: do NOT make Supabase calls directly inside this callback (can deadlock).
    if (!authListenerRegistered) {
      authListenerRegistered = true;
      supabase.auth.onAuthStateChange((event, session) => {
        // Initial session is already handled above via getSession().
        if (event === 'INITIAL_SESSION') return;
        setTimeout(async () => {
          try {
            if (session?.user) {
              const profile = await fetchProfile(session.user.id);
              const user = profile ?? fallbackUser(session.user);
              writeCachedUser(user);
              set({ user, isAuthenticated: true, isLoading: false });
            } else {
              set({ user: null, isAuthenticated: false, isLoading: false });
            }
          } catch {
            // On unexpected errors, fall back to session presence.
            if (session?.user) {
              const user = fallbackUser(session.user);
              writeCachedUser(user);
              set({ user, isAuthenticated: true, isLoading: false });
            } else {
              set({ user: null, isAuthenticated: false, isLoading: false });
            }
          }
        }, 0);
      });
    }
  },

  login: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data.user) throw new Error('Login failed. No user session returned.');

    const profile = await fetchProfile(data.user.id);
    const user = profile ?? fallbackUser(data.user);
    writeCachedUser(user);
    set({
      user,
      isAuthenticated: true,
      isLoading: false,
    });
  },

  register: async (username, email, password) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username } },
    });
    if (error) throw error;

    // If email confirmation is disabled, a session exists and we can sign in immediately.
    if (data.session && data.user) {
      await supabase.from('profiles').upsert({ id: data.user.id, email, username });
      const profile = await fetchProfile(data.user.id);
      const user = profile ?? { id: data.user.id, email, username };
      writeCachedUser(user);
      set({
        user,
        isAuthenticated: true,
        isLoading: false,
      });
      return { needsConfirmation: false };
    }

    // Email confirmation required: no session yet.
    set({ user: null, isAuthenticated: false, isLoading: false });
    return { needsConfirmation: true };
  },

  logout: async () => {
    writeCachedUser(null);
    try { await supabase.auth.signOut(); } catch { /* offline logout */ }
    set({ user: null, isAuthenticated: false, isLoading: false });
  },

  updateUser: (data) => {
    const { user } = get();
    if (user) {
      const next = { ...user, ...data };
      writeCachedUser(next);
      set({ user: next });
    }
  },
}));
