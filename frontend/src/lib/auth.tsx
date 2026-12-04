import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setCsrfToken, type AccessRole } from "./api";
import {clearEditorRecovery} from "./draftRecovery";

interface AuthContextValue {
  authenticated: boolean;
  role: AccessRole|null;
  username:string|null;
  canEdit: boolean;
  canManage: boolean;
  loading: boolean;
  discordEnabled: boolean;
  groupPasswordEnabled: boolean;
  loginMember: (groupName:string,password:string) => Promise<void>;
  login: (password: string,username?:string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword:(current:string,next:string)=>Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const validRole=(role:unknown):role is AccessRole=>role==="admin"||role==="member"||role==="officer"||role==="analyst";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AccessRole|null>(null);
  const [username,setUsername]=useState<string|null>(null);
  const authenticated = role!==null;
  const [loading, setLoading] = useState(true);
  const [discordEnabled, setDiscordEnabled] = useState(false);
  const [groupPasswordEnabled, setGroupPasswordEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    api.csrf().then(session=>{
      if(!active)return;
      setCsrfToken(session.csrf_token);
      setDiscordEnabled(session.discord_enabled === true);setGroupPasswordEnabled(session.group_password_enabled === true);
      if(session.authenticated&&(session.role==="member"||session.role==="analyst"))clearEditorRecovery();
      setRole(session.authenticated&&validRole(session.role)?session.role:null);
      setUsername(session.authenticated?session.username??null:null);
    }).catch(()=>{
      if(active){setRole(null);setUsername(null)}
    }).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[]);

  useEffect(()=>{
    if(!role||role==="admin")return;
    let active=true;
    const expired=()=>{
      if(!active)return;
      active=false;
      clearEditorRecovery();
      setCsrfToken(null);setRole(null);setUsername(null);
      setLoading(true);
      void api.csrf().then(session=>{setCsrfToken(session.csrf_token);setDiscordEnabled(session.discord_enabled === true);setGroupPasswordEnabled(session.group_password_enabled === true)}).catch(()=>{}).finally(()=>setLoading(false));
    };
    window.addEventListener("vzn-auth-expired",expired);
    return ()=>{active=false;window.removeEventListener("vzn-auth-expired",expired)};
  },[role]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authenticated,role,username,
      canEdit:role==="admin"||role==="officer",
      canManage:role==="admin",
      loading,discordEnabled,groupPasswordEnabled,
      loginMember:async(groupName,password)=>{
        const result=await api.loginMember(groupName,password);
        if(result.role!=="member")throw new Error("Unrecognized access role");
        clearEditorRecovery();
        setCsrfToken(result.csrf_token);setUsername(null);setRole(result.role);
      },
      login:async(password,loginName)=>{
        const result=await api.login(password,loginName);
        if(!validRole(result.role))throw new Error("Unrecognized access role");
        clearEditorRecovery();
        setCsrfToken(result.csrf_token);
        setUsername(result.username??null);
        setRole(result.role);
      },
      logout:async()=>{
        await api.logout();
        clearEditorRecovery();
        setCsrfToken(null);setRole(null);setUsername(null);
        const session=await api.csrf();
        setCsrfToken(session.csrf_token);
        setDiscordEnabled(session.discord_enabled === true);setGroupPasswordEnabled(session.group_password_enabled === true);
      },
      changePassword:async(current,next)=>{
        await api.changePersonalPassword(current,next);
        clearEditorRecovery();
        setCsrfToken(null);setRole(null);setUsername(null);
        const session=await api.csrf();
        setCsrfToken(session.csrf_token);
        setDiscordEnabled(session.discord_enabled === true);setGroupPasswordEnabled(session.group_password_enabled === true);
      },
    }),
    [authenticated,role,username,loading,discordEnabled,groupPasswordEnabled],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
