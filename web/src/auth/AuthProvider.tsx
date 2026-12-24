import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { authApi } from '../api/endpoints';
import { ApiError, setSessionExpiredHandler } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import type { AuthResponse, User } from '../api/types';
import { clearUserBoardCopies } from '../board/sync/localCopy';
import { clearToken, getToken, saveToken } from './tokenStore';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'unreachable'; retry: () => void }
  | { status: 'signedIn'; user: User; token: string };

interface AuthContextValue {
  auth: AuthState;
  signIn: (response: AuthResponse) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Holds the current token and the user it belongs to (`GET /api/auth/me`). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(getToken);
  const me = useQuery({
    queryKey: queryKeys.me(token),
    queryFn: authApi.me,
    enabled: token !== null,
    staleTime: Infinity,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });

  const userId = useRef<string | null>(null);
  useEffect(() => {
    if (me.data) userId.current = me.data.id;
  }, [me.data]);

  const endSession = useCallback(() => {
    clearToken();
    queryClient.clear();
    setToken(null);
  }, [queryClient]);

  // Any 401 on an authenticated call: the session is over. Signing out makes RequireAuth send the user to
  // /login?next=<current page>. Board copies are kept here, so edits not yet synced survive signing back in.
  useEffect(() => {
    setSessionExpiredHandler(endSession);
    return () => setSessionExpiredHandler(null);
  }, [endSession]);

  const value = useMemo<AuthContextValue>(() => {
    // Signing out on purpose also removes this user's offline board copies from the browser.
    const signOut = () => {
      const leaving = userId.current;
      endSession();
      if (leaving) void clearUserBoardCopies(leaving);
    };
    const signIn = ({ token: next, user }: AuthResponse) => {
      saveToken(next);
      queryClient.setQueryData(queryKeys.me(next), user);
      setToken(next);
    };
    return { auth: toAuthState(token, me), signIn, signOut };
  }, [token, me, queryClient, endSession]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

function toAuthState(token: string | null, me: UseQueryResult<User>): AuthState {
  if (token === null) return { status: 'signedOut' };
  if (me.data) return { status: 'signedIn', user: me.data, token };
  // An expired or foreign token: treat as signed out; signing in again replaces it.
  if (me.error instanceof ApiError && me.error.status === 401) return { status: 'signedOut' };
  if (me.error) return { status: 'unreachable', retry: () => void me.refetch() };
  return { status: 'loading' };
}

export function useAuth(): AuthContextValue {
  const context = use(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}

/** The signed-in user; only for components rendered behind <RequireAuth>. */
export function useCurrentUser(): { user: User; token: string } {
  const { auth } = useAuth();
  if (auth.status !== 'signedIn') throw new Error('useCurrentUser needs a signed-in user');
  return auth;
}
