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
  useEffect(()=>{
    let active=true;
    if(groupId)api.memberAccess(groupId).then(value=>{if(active)setAccess(value)})
      .catch(e=>{if(active)setError(e.message)});
    return()=>{active=false};
  },[groupId]);
  const scope=groups.find(g=>g.id===access?.group_id)?.name;
  useEffect(()=>{
    const activeGroups=groups.filter(g=>g.status==="active");
    if(!activeGroups.some(g=>g.id===groupId))
      setGroupId((selectedGroup?.status==="active" ? selectedGroup : activeGroups[0])?.id??"");
  },[groupId,groups,selectedGroup]);
  const save=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{setAccess(await api.setMemberAccess(groupId,password));setPassword("");setMessage("Member access enabled. Previous member sessions have been revoked.");onChanged()}
    catch(e){setError(e instanceof Error?e.message:"Unable to save access")}
    finally{setBusy(false)}
  };
  const disable=async()=>{
    setBusy(true);setError("");setMessage("");
    try{setAccess(await api.disableMemberAccess(groupId));setPassword("");setMessage("Password access disabled for this group. Its password sessions have been revoked.");onChanged()}
    catch(e){setError(e instanceof Error?e.message:"Unable to disable access")}
    finally{setBusy(false)}
  };
  return <><SectionHeader title={t("Member access")} description={t("Set a separate read-only password for each group. Its name is the login.")}/>
    <div className="member-access-summary"><span className={!access?"member-access-loading":access.enabled?"member-access-enabled":"member-access-disabled"}>{access?access.enabled?t("Enabled"):t("Disabled"):t("Loading access…")}</span>{access?.enabled&&<strong>{scope??access.group_id}</strong>}</div>
    <p className="member-access-description">{t("Members can view the roster, calendar, published results and activity. They cannot edit records or access drafts, other groups, or Administration.")}</p>
    <form className="record-form" onSubmit={save}>
      <label>{t("Alliance group")}<select aria-label={t("Alliance group")} value={groupId} onChange={e=>{const next=e.target.value;if(next===groupId)return;setAccess(null);setGroupId(next);setPassword("");setError("");setMessage("")}} disabled={busy} required>{groups.filter(g=>g.status==="active").map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>{t("Member password")}<input aria-label={t("Member password")} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={14} maxLength={512} required disabled={busy||!access}/><small>{t("At least 14 characters. Use a password different from your admin password. The password cannot be retrieved after saving.")}</small></label>
      {access?.enabled&&<p className="admin-form-note member-access-warning">{t("Changing the password signs out only password viewers of this group.")}</p>}
      {error&&<Notice tone="error">{displayError(error)}</Notice>}{message&&<Notice tone="success">{translateLabel(message)}</Notice>}
      <div className="button-row"><button type="submit" className="button button--primary" disabled={busy||!access||!groupId}>{access?.enabled?t("Replace member password"):t("Enable member access")}</button>{access?.enabled&&<button type="button" className="button button--secondary member-access-revoke" disabled={busy} onClick={()=>void disable()}>{t("Disable member access")}</button>}</div>
    </form>
  </>;
}
