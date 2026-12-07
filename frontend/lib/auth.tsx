'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, SESSION_KEY } from './api';

export interface Permission {
  rightIdentifier: string;
  canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; canApprove: boolean; canPrint: boolean;
}
export interface SessionUser { userId: number; userName: string; roleId: number; roleName: string; userPhoto?: string }
interface Session { token: string; user: SessionUser; permissions: Permission[] }
export type Action = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'print';

interface Ctx {
  ready: boolean;
  user: SessionUser | null;
  login(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }>;
  logout(): void;
  can(right: string, action?: Action): boolean;
}
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

const FLAG: Record<Action, keyof Permission> = {
  view: 'canView', create: 'canCreate', edit: 'canEdit', delete: 'canDelete', approve: 'canApprove', print: 'canPrint',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setSession(JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null'));
    } catch {
      setSession(null);
    }
    setReady(true);
  }, []);

  const login: Ctx['login'] = useCallback(async (email, password) => {
    try {
      const j: any = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: email, password } });
      if (!j.isSuccess) return { ok: false, message: j.message ?? 'Sign-in failed.' };
      if (!j.token) return { ok: false, message: j.message ?? 'This account cannot use the dashboard. Please contact the administrator.' };
      const s: Session = { token: j.token, user: j.result, permissions: j.permissions ?? [] };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
      setSession(s);
      return { ok: true };
    } catch (e: any) {
      return { ok: false, message: e?.message ?? 'Sign-in failed.' };
    }
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    window.location.assign('/login');
  }, []);

  const can = useCallback(
    (right: string, action: Action = 'view') => {
      if (!session) return false;
      if (session.user.roleName === 'Super Admin') return true;
      const p = session.permissions.find((x) => x.rightIdentifier === right);
      return !!p && !!p[FLAG[action]];
    },
    [session],
  );

  const value = useMemo(() => ({ ready, user: session?.user ?? null, login, logout, can }), [ready, session, login, logout, can]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
