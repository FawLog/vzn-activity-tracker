import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setCsrfToken, type AccessRole } from "./api";
import {clearEditorRecovery} from "./draftRecovery";

interface AuthContextValue {
  authenticated: boolean;
  role: AccessRole|null;
  canEdit: boolean;
  loading: boolean;
  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AccessRole|null>(null);
  const authenticated = role === "admin" || role === "member";
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .csrf()
      .then((session) => {
        if (!active) return;
        setCsrfToken(session.csrf_token);
        if(session.authenticated&&session.role==="member")clearEditorRecovery();
        setRole(session.authenticated&&(session.role==="admin"||session.role==="member")?session.role:null);
      })
      .catch(() => {
        if (active) setRole(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(()=>{
    if(role!=="member")return;
    let active=true;
    const expired=()=>{
      if(!active)return;
      setCsrfToken(null);setRole(null);
      setLoading(true);
      void api.csrf().then(session=>setCsrfToken(session.csrf_token)).catch(()=>{}).finally(()=>setLoading(false));
    };
    window.addEventListener("vzn-auth-expired",expired);
    return ()=>{active=false;window.removeEventListener("vzn-auth-expired",expired)};
  },[role]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authenticated,
      role,
      canEdit: role==="admin",
      loading,
      login: async (password: string) => {
        const result = await api.login(password);
        setCsrfToken(result.csrf_token);
        if(result.role!=="admin"&&result.role!=="member")throw new Error("Unrecognized access role");
        if(result.role==="member")clearEditorRecovery();
        setRole(result.role);
      },
      logout: async () => {
        await api.logout();
        clearEditorRecovery();
        setCsrfToken(null);
        setRole(null);
        const session = await api.csrf();
        setCsrfToken(session.csrf_token);
      },
    }),
    [authenticated, role, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
