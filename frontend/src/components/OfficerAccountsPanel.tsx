import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useEffect,useState,type FormEvent} from "react";
import {api,type PersonalAccount} from "../lib/api";
import {useGroupContext} from "../lib/group-context";
import {SectionHeader} from "./Page";
import {Notice,LoadingState} from "./Feedback";

export function OfficerAccountsPanel({onChanged}:{onChanged:()=>void}){
  const {groups,selectedGroup}=useGroupContext();
  const [items,setItems]=useState<PersonalAccount[]|null>(null);
  const [groupId,setGroupId]=useState(selectedGroup?.id??"");
  const [username,setUsername]=useState("");
  const [role,setRole]=useState<PersonalAccount["role"]>("officer");
  const [password,setPassword]=useState("");
  const [resetId,setResetId]=useState("");
  const [resetPassword,setResetPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{if(!groupId&&selectedGroup?.status==="active")setGroupId(selectedGroup.id)},[groupId,selectedGroup]);
  useEffect(()=>{let live=true;api.accounts().then(r=>{if(live)setItems(r.items)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[]);
  const saveItem=(item:PersonalAccount)=>setItems(old=>[...(old??[]).filter(a=>a.id!==item.id),item].sort((a,b)=>a.username.localeCompare(b.username)));
  const perform=async(fn:()=>Promise<PersonalAccount>,success:string)=>{
    setBusy(true);setError("");setMessage("");
    try{saveItem(await fn());setMessage(success);setPassword("");setResetPassword("");setResetId("");onChanged()}
    catch(e){setError(e instanceof Error?e.message:"Account change failed")}
    finally{setBusy(false)}
  };
  const create=(e:FormEvent)=>{e.preventDefault();void perform(async()=>{const account=await api.createAccount({username,group_id:groupId,role,password});setUsername("");return account},"Personal account created. Share the temporary password privately.")};
  const reset=(e:FormEvent)=>{e.preventDefault();void perform(()=>api.resetAccount(resetId,resetPassword),"Password replaced. Previous personal sessions revoked.")};
  return <>
    <SectionHeader title={t("Officer accounts")} description={t("Named access to one alliance group. The owner retains administrative control.")}/>
    <p className="personal-accounts-note">{t("Officer: manage players, membership, event records and schedules in the assigned group. Analyst: read published data only. Neither can manage credentials or group configuration. Disable an account to revoke its sessions; resetting its password explicitly re-enables it.")}</p>
    <form className="record-form" onSubmit={create}>
      <label>{t("Personal username")}<input value={username} onChange={e=>setUsername(e.target.value)} required minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}" autoComplete="off" disabled={busy}/></label>
      <label>{t("Account group")}<select value={groupId} onChange={e=>setGroupId(e.target.value)} required disabled={busy}><option value="">{t("Select a group")}</option>{groups.filter(g=>g.status==="active").map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>{t("Account role")}<select value={role} onChange={e=>setRole(e.target.value as PersonalAccount["role"])} disabled={busy}><option value="officer">{t("Officer")}</option><option value="analyst">{t("Analyst")}</option></select></label>
      <label>{t("Temporary password")}<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={14} maxLength={512} required disabled={busy}/><small>{t("At least 14 characters. Use a unique password; it cannot be retrieved.")}</small></label>
      <button className="button button--primary" disabled={busy||!groupId} type="submit">{t("Create account")}</button>
    </form>
    {error&&<Notice tone="error">{displayError(error)}</Notice>}{message&&<Notice tone="success">{translateLabel(message)}</Notice>}
    <SectionHeader title={t("Personal access")} description={t("Passwords are never displayed. To reassign role or group, disable the old account and create a new one.")}/>
    {!items&&!error?<LoadingState label={t("Loading accounts")}/>:items?.length===0?<p className="personal-accounts-note">{t("No personal accounts yet.")}</p>:<div className="personal-accounts-list" aria-label={t("Personal accounts")}>{items?.map(a=><div key={a.id}>
      <strong>{a.username} · {translateLabel(a.role)}</strong><span>{groups.find(g=>g.id===a.group_id)?.name??a.group_id} · {a.enabled?t("Enabled"):t("Disabled")}</span>
      <div className="button-row"><button type="button" className="button button--secondary" disabled={busy} onClick={()=>{setResetId(a.id);setResetPassword("");setError("");setMessage("")}}>{a.enabled?t("Reset password"):t("Re-enable with new password")}</button>{!!a.enabled&&<button type="button" className="button button--quiet" disabled={busy} onClick={()=>{if(window.confirm(t("Disable {username} and revoke all personal sessions?",{username:a.username})))void perform(()=>api.disableAccount(a.id),"Account disabled. All personal sessions revoked.")}}>{t("Disable account")}</button>}</div>
      {resetId===a.id&&<form className="record-form" onSubmit={reset}><label>{t("New password for {username}",{username:a.username})}<input type="password" autoComplete="new-password" minLength={14} maxLength={512} required value={resetPassword} onChange={e=>setResetPassword(e.target.value)} disabled={busy}/></label><div className="button-row"><button type="submit" className="button button--primary" disabled={busy}>{t("Replace password & enable")}</button><button type="button" className="button button--quiet" disabled={busy} onClick={()=>{setResetId("");setResetPassword("")}}>{t("Cancel")}</button></div></form>}
    </div>)}</div>}
  </>;
}
