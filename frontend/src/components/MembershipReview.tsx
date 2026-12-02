import {displayError} from "../lib/i18n/errors";
import {t,translateLabel} from "../lib/i18n";
import {useEffect,useState,type FormEvent} from "react";
import {api} from "../lib/api";
import {formatTimestamp} from "../lib/format";
import type {MembershipAction,MembershipDecision,MembershipDetail,MembershipReviewItem} from "../lib/membership";
import type {Alliance} from "../lib/types";
import {ErrorState,LoadingState} from "./Feedback";
import {SectionHeader} from "./Page";

const message=(error:unknown)=>error instanceof Error?error.message:"Membership request failed";
const day=()=>new Date().toISOString().slice(0,10);

export function MembershipEditor({groupId,fid,alliances,onChanged}:{groupId:string;fid:string;alliances:Alliance[];onChanged:()=>void}){
 const [data,setData]=useState<MembershipDetail|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reload,setReload]=useState(0);
 const [action,setAction]=useState<MembershipAction>("change");
 const [target,setTarget]=useState("");
 const [effective,setEffective]=useState(day);
 const [interval,setInterval]=useState("");
 const [reason,setReason]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;setData(null);setError("");api.membership(groupId,fid).then(v=>{if(active)setData(v)}).catch(e=>{if(active)setError(message(e))});return()=>{active=false}},[groupId,fid,reload]);
 const closed=data?.history.filter(h=>h.ended_observed_at)??[];
 const selected=closed.find(h=>String(h.id)===interval);
 const targetId=target==="__outside__"?null:target;
 const different=action==="change"?!!target&&targetId!==data?.home_alliance_id:action==="correct"?!!target&&!!selected&&(targetId!==selected.alliance_id||(targetId===null&&!selected.confirmed_outside)):true;
 const valid=!!data?.can_change&&different&&reason.trim().length>=3&&confirmed&&(action!=="change"||!!effective&&effective<=day())&&(action!=="temporary"||!!data.home_alliance_id&&data.reasons.length>0)&&(action!=="resume"||data.manual_home&&!!data.home_alliance_id&&data.status==="active");
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!data||!valid||busy)return;setBusy(true);setError("");setNotice("");
  const payload:MembershipDecision={action,revision:data.revision,reason:reason.trim(),confirmed:true,...(action==="change"?{alliance_id:targetId,effective_on:effective}:action==="correct"?{alliance_id:targetId,interval_id:Number(interval)}:{})};
  try{const next=await api.decideMembership(groupId,fid,payload);setData(next);setAction("change");setTarget("");setReason("");setConfirmed(false);setInterval("");setNotice("Membership decision saved. Historical event evidence was not changed.");onChanged()}catch(e){setError(message(e));setConfirmed(false)}finally{setBusy(false)}
 };
 if(!data)return error?<ErrorState message={error} action={<button className="button button--quiet" onClick={()=>setReload(n=>n+1)}>{t("Reload membership")}</button>}/>:<LoadingState label={t("Loading membership evidence")}/>;
 return <section className="data-panel" aria-label={t("Membership management")}>
  <SectionHeader title={t("Membership management")} description={(data.nickname??fid)+" · "+fid}/>
  <div className="history-list"><div><strong>{t("Home: {name}",{name:data.home_name??(data.status==="archived"?t("Outside tracked alliances"):t("Unknown"))})}</strong><span>{t(data.manual_home?"Officer-confirmed · automatic home changes paused":"Automatic observation policy")}</span></div>
  <div><strong>{t("Last known: {name}",{name:data.latest_observation?.alliance_name??t("Unknown")})}</strong><span>{data.latest_observation?formatTimestamp(data.latest_observation.observed_at):t("No confirmed observation")}</span></div>
  {data.missing&&<div><strong>{t("Missing from complete primary roster")}</strong><span>{t("Since {since} · checked {checked}",{since:formatTimestamp(data.missing.since),checked:formatTimestamp(data.missing.last_checked)})}</span></div>}</div>
  {data.reasons.length>0&&<p>{data.reasons.map(reason=>translateLabel(reason)).join(" · ")}</p>}
  {data.can_change?<form onSubmit={submit} className="manual-review">
   <label className="select-control"><span>{t("Decision")}</span><select aria-label={t("Membership decision")} value={action} disabled={busy} onChange={e=>{setAction(e.target.value as MembershipAction);setTarget("");setInterval("");setConfirmed(false)}}>
    <option value="change">{t("Confirm departure / transfer / return")}</option><option value="temporary" disabled={!data.home_alliance_id||!data.reasons.length}>{t("Confirm temporary visit / keep home")}</option><option value="correct" disabled={!closed.length}>{t("Correct closed historical interval")}</option><option value="resume" disabled={!data.manual_home||!data.home_alliance_id||data.status!=="active"}>{t("Resume automatic transitions")}</option>
   </select></label>
   {action==="correct"&&<label className="select-control"><span>{t("Historical interval")}</span><select aria-label={t("Historical interval")} value={interval} disabled={busy} onChange={e=>{setInterval(e.target.value);setConfirmed(false)}}><option value="">{t("Select closed interval")}</option>{closed.map(h=><option key={h.id} value={h.id}>{h.alliance_name??t("Outside / unknown")} · {h.effective_observed_at.slice(0,10)} – {h.ended_observed_at?.slice(0,10)}</option>)}</select></label>}
   {(action==="change"||action==="correct")&&<label className="select-control"><span>{t("Confirmed home")}</span><select aria-label={t("Confirmed home")} value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);setConfirmed(false)}}><option value="">{t("Select confirmed home")}</option><option value="__outside__">{t("Outside tracked alliances (departed)")}</option>{alliances.filter(a=>action==="correct"||a.status==="active").map(a=><option key={a.id} value={a.id}>{a.tag} · {a.name}</option>)}</select></label>}
   {action==="change"&&<label>{t("Effective UTC date (first full day of new membership)")}<input type="date" aria-label={t("Effective membership date")} value={effective} max={day()} disabled={busy} onChange={e=>{setEffective(e.target.value);setConfirmed(false)}} required/></label>}
   <label>{t("Reason")}<textarea aria-label={t("Membership reason")} value={reason} maxLength={500} required disabled={busy} onChange={e=>{setReason(e.target.value);setConfirmed(false)}}/></label>
   <p>{action==="change"?t("Closes the current interval and changes the current roster. Future observations remain visible, but home changes require another decision until automatic transitions are resumed."):action==="correct"?t("Changes only the selected closed interval's home. Dates and raw observations are preserved. Published analytics may change; event evidence remains unchanged."):action==="temporary"?t("Acknowledges the current evidence without changing home or resetting the automatic 48-hour rule. New evidence can reopen review."):t("Keeps the current home. Only fresh observations can start automatic transitions; pending transitions are reset.")}</p>
   <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> {t("I verified this membership decision and its historical effect.")}</label>
   <div><button type="submit" className="button button--primary" disabled={!valid||busy}>{t(busy?"Saving…":"Confirm membership decision")}</button> <button type="button" className="button button--quiet" disabled={busy} onClick={()=>{setConfirmed(false);setReload(n=>n+1)}}>{t("Reload evidence")}</button></div>
  </form>:<p>{t("Unconfirmed technical identity. Confirm through roster synchronization first.")}</p>}
  {error&&<p role="alert">{displayError(error)}</p>}{notice&&<p role="status">{translateLabel(notice)}</p>}
  {!!data.decisions.length&&<details><summary>{t("Officer decisions ({count})",{count:data.decisions.length})}</summary><div className="history-list">{data.decisions.map(d=><div key={d.id}><strong>{translateLabel(d.decision.action??"Manual correction")} · {d.decision.reason??t("No recorded reason")}</strong><span>{formatTimestamp(d.classified_at)} · {d.from_name??t("Outside / unknown")} → {d.to_name??t("Outside / unknown")}</span></div>)}</div></details>}
 </section>
}

export function MembershipReview({groupId,alliances,onChanged}:{groupId:string;alliances:Alliance[];onChanged:()=>void}){
 const [items,setItems]=useState<MembershipReviewItem[]|null>(null);
 const [error,setError]=useState("");
 const [reload,setReload]=useState(0);
 const [selected,setSelected]=useState<string|null>(null);
 useEffect(()=>{let active=true;setError("");api.membershipReview(groupId).then(r=>{if(active)setItems(r.items)}).catch(e=>{if(active)setError(message(e))});return()=>{active=false}},[groupId,reload]);
 return <section className="data-panel" aria-label={t("Membership review")}>
  <details><summary>{t("Membership review")} {items?"("+items.length+")":""}</summary>
  <p>{t("Review missing or conflicting observations. Automatic departure requires fresh complete rosters of every tracked active alliance more than 48 hours apart.")}</p>
  <button className="button button--quiet" onClick={()=>setReload(n=>n+1)}>{t("Refresh review")}</button>
  {error?<ErrorState message={error}/>:!items?<LoadingState label={t("Loading membership review")}/>:!items.length?<p>{t("No unresolved membership signals.")}</p>:<div className="history-list">{items.map(r=><div key={r.fid}><button className="table-link" onClick={()=>setSelected(r.fid)}>{r.nickname??r.fid}</button><span>{r.home_name??t("Outside / unknown")} · {r.reasons.map(reason=>translateLabel(reason)).join(" · ")}</span></div>)}</div>}
  {selected&&<><button className="button button--quiet" onClick={()=>setSelected(null)}>{t("Close membership editor")}</button><MembershipEditor key={groupId+":"+selected} groupId={groupId} fid={selected} alliances={alliances} onChanged={()=>{setReload(n=>n+1);onChanged()}}/></>}
  </details>
 </section>
}
