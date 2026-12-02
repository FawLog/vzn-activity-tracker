import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import { useEffect, useState, type FormEvent } from "react";
import { api, type MemberAccess } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { SectionHeader } from "./Page";
import { Notice } from "./Feedback";

export function MemberAccessPanel({onChanged}:{onChanged:()=>void}){
  const {groups,selectedGroup}=useGroupContext();
  const [access,setAccess]=useState<MemberAccess|null>(null);
  const [groupId,setGroupId]=useState(selectedGroup?.id??"");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{let active=true;api.memberAccess().then(value=>{if(active){setAccess(value);if(value.group_id)setGroupId(value.group_id)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
  const scope=groups.find(g=>g.id===access?.group_id)?.name;
  useEffect(()=>{if(!groupId&&selectedGroup?.status==="active")setGroupId(selectedGroup.id)},[groupId,selectedGroup]);
  const save=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{setAccess(await api.setMemberAccess(groupId,password));setPassword("");setMessage("Member access enabled. Previous member sessions have been revoked.");onChanged()}
    catch(e){setError(e instanceof Error?e.message:"Unable to save access")}
    finally{setBusy(false)}
  };
  const disable=async()=>{
    setBusy(true);setError("");setMessage("");
    try{setAccess(await api.disableMemberAccess());setPassword("");setMessage("Member access disabled. All member sessions revoked.");onChanged()}
    catch(e){setError(e instanceof Error?e.message:"Unable to disable access")}
    finally{setBusy(false)}
  };
  return <><SectionHeader title={t("Member access")} description={t("A separate shared password for read-only access to one alliance group.")}/>
    <div className="member-access-summary"><span className={!access?"member-access-loading":access.enabled?"member-access-enabled":"member-access-disabled"}>{access?access.enabled?t("Enabled"):t("Disabled"):t("Loading access…")}</span>{access?.enabled&&<strong>{scope??access.group_id}</strong>}</div>
    <p className="member-access-description">{t("Members can view the roster, calendar, published results and activity. They cannot edit records or access drafts, other groups, or Administration.")}</p>
    <form className="record-form" onSubmit={save}>
      <label>{t("Alliance group")}<select aria-label={t("Alliance group")} value={groupId} onChange={e=>setGroupId(e.target.value)} disabled={busy||!access} required>{groups.filter(g=>g.status==="active").map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>{t("Member password")}<input aria-label={t("Member password")} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={14} maxLength={512} required disabled={busy||!access}/><small>{t("At least 14 characters. Use a password different from your admin password. The password cannot be retrieved after saving.")}</small></label>
      {access?.enabled&&<p className="admin-form-note member-access-warning">{t("Saving a new password or changing the group signs out all current members.")}</p>}
      {error&&<Notice tone="error">{displayError(error)}</Notice>}{message&&<Notice tone="success">{translateLabel(message)}</Notice>}
      <div className="button-row"><button type="submit" className="button button--primary" disabled={busy||!access||!groupId}>{access?.enabled?t("Replace member password"):t("Enable member access")}</button>{access?.enabled&&<button type="button" className="button button--secondary member-access-revoke" disabled={busy} onClick={()=>void disable()}>{t("Disable member access")}</button>}</div>
    </form>
  </>;
}
