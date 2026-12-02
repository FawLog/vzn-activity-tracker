import {displayError} from "../lib/i18n/errors";
import {creationEventLabel} from "../lib/calendar-event-options";
import {translateLabel} from "../lib/i18n";
import {t} from "../lib/i18n";
import { allowNavigation, useNavigationGuard } from "../lib/navigation-guard";
import {useEffect,useRef,useState} from "react";
import {api} from "../lib/api";
import {cycleDraft,cycleIntervalDays,cycleOccurrences,moveCyclePhaseStart,legionPhases,cycleReference,initialCycleCount,type CycleKind,type CycleSeries} from "../lib/calendar-cycles";
import {creationEventOptions,cycleTypes} from "../lib/calendar-event-options";
import {weekStart,calendarEndLabel,type CalendarOccurrence} from "../lib/calendar";
import {CalendarEndField} from "./CalendarEndField";
import {serializeTime,utcInput,type ScheduleFields} from "../lib/schedule-editor";
import type {Alliance} from "../lib/types";
import {CycleReconcileEditor} from "./CycleReconcileEditor";
type Props={onAdvanced?:(type:string)=>void;onEvent?:(type:string)=>void;initialKind?:CycleKind;groupId:string;alliances:Alliance[];preferred?:string;day:string;onClose:()=>void;onSaved:(day:string)=>void};
export function CycleEditor({initialKind="canyon",onAdvanced,onEvent,groupId,alliances,preferred,day,onClose,onSaved}:Props){
  const active=alliances.filter(a=>a.group_id===groupId&&a.status==="active"&&a.alliance_type==="primary");
  const [kind,setKind]=useState<CycleKind>(initialKind);
  const owner=active.find(a=>a.id===preferred)?.id??active[0]?.id??"";
  const [anchor,setAnchor]=useState(weekStart(day));
  const [phases,setPhases]=useState<ScheduleFields[]>([]);
  const [count,setCount]=useState(3);
  const [rolling,setRolling]=useState(true);
  const [twoLegions,setTwoLegions]=useState(false);
  const interval=cycleIntervalDays(kind);
  const canRoll=interval!==null&&interval>=7&&interval<=60;
  const autoRenew=rolling&&canRoll;
  const effectiveCount=initialCycleCount(interval,autoRenew,count);
  let cycles:ScheduleFields[][]=[],repeatError="";
  if(phases.length)try{cycles=cycleOccurrences(kind,phases,effectiveCount,interval??1);}catch(e){repeatError=e instanceof Error?e.message:"Invalid cycle";}
  const [review,setReview]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const request=useRef<{fingerprint:string;key:string}|null>(null);
  const fingerprint=JSON.stringify({kind,owner,anchor,phases,effectiveCount,twoLegions,autoRenew});
  const initial=useRef(fingerprint);
  useNavigationGuard(initial.current!==fingerprint,busy);
  const invalidate=()=>{setPhases([]);setReview("");setError("");};
  function preview(){
    try{
      const a=active.find(a=>a.id===owner);
      if(!a)throw Error("Choose an active alliance");
      const draft=cycleDraft(kind,anchor,a.state_id,a.id);
      setPhases(kind==="svs"?draft:legionPhases(draft,twoLegions));setReview("");setError("");
    }catch(e){setError(e instanceof Error?e.message:"Unable to preview");}
  }
  function patch(index:number,next:Partial<ScheduleFields>){
    setPhases(old=>old.map((p,i)=>i===index?{...p,...next}:p));setReview("");
  }
  async function save(){
    if(lock.current||review!==fingerprint||!phases.length||repeatError||effectiveCount>1&&interval===null)return;
    lock.current=true;setBusy(true);setError("");
    try{
      if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,key:crypto.randomUUID()};
      const result=await api.createCycle(groupId,{kind,phases,request_key:request.current.key,...(effectiveCount>1&&interval!==null?{occurrence_count:effectiveCount,interval_days:interval,rolling:autoRenew}:{})});
      onSaved((kind==="svs"?result.items.find(p=>p.phase==="Preparation")??result.items[0]:result.items[0]).starts_at.slice(0,10));
    }catch(e){setError(e instanceof Error?e.message:"Unable to save cycle");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="data-panel calendar-editor" aria-label={t("Cycle editor")}>
    <h2>{t("Add event cycle")}</h2><p>{t("Review every phase. This creates linked calendar entries only, never actual event results.")}</p>
    <fieldset disabled={busy} className="calendar-editor-fields">
      <label>{t("Event type")}<select value={"cycle:"+kind} onChange={e=>{const type=e.target.value;if(onEvent){onEvent(type);return;}if(cycleTypes[type]){setKind(cycleTypes[type]);invalidate();}}}>{creationEventOptions.filter(([type])=>onEvent||cycleTypes[type]).map(([type,label])=><option key={type} value={type}>{creationEventLabel(type,label)}</option>)}</select></label>
      <p className="manual-help">{t(kind==="svs"?"State":"Primary alliance")}: {active.find(a=>a.id===owner)?.tag??t("Not configured")} · #{active.find(a=>a.id===owner)?.state_id??"—"}</p>
      <label>{kind==="svs"?t("Preparation starts (Monday, 00:00 UTC)"):t("Event starts (Monday, 00:00 UTC)")}<input type="date" value={anchor} onChange={e=>{setAnchor(e.target.value);invalidate();}}/></label>
      {canRoll&&<label className="calendar-checkbox"><input type="checkbox" checked={autoRenew} onChange={e=>{setRolling(e.target.checked);setReview("");}}/>{t("Automatically maintain full cycles")}</label>}
      {!autoRenew&&<label>{t("Cycles to schedule (including first)")}<input type="number" min={1} max={interval?Math.min(14,1+Math.floor(366/interval)):1} value={count} onChange={e=>{setCount(Number(e.target.value));setReview("");}}/></label>}
      <small>{interval?t("Game repeat rule: every {count} days. Future cycles are estimates. ",{count:interval})+t(autoRenew?"Initial 60-day preview; renewed automatically.":"Finite preview."):t("No fixed repeat rule; schedule one cycle.")}</small>
      {kind!=="svs"&&<label className="calendar-checkbox"><input type="checkbox" checked={twoLegions} onChange={e=>{setTwoLegions(e.target.checked);if(phases.length)setPhases(legionPhases(phases,e.target.checked));setReview("");}}/>{t("Schedule Legion 2")}</label>}
      <button type="button" className="button button--quiet" onClick={preview}>{t("Preview cycle")}</button>
      {kind!=="svs"&&onAdvanced&&<button type="button" className="button button--quiet" onClick={()=>{if(allowNavigation())onAdvanced(kind);}}>{t("Advanced: schedule battle only")}</button>}
    </fieldset>
    {!!phases.length&&<div className="calendar-series-preview calendar-cycle-preview">
      <p>{t("All suggested dates are estimated.")} {t(kind==="svs"?"Matchmaking starts two days before preparation. Check the estimated Field Triage end against the game timer.":"Set confirmed legion times when known.")}</p>
      {cycleReference(kind)?.scheduleOverride&&<p><a href={cycleReference(kind)?.scheduleOverride?.source} target="_blank" rel="noreferrer">{t("Schedule supplement")}</a> · {cycleReference(kind)?.scheduleOverride?.note}</p>}
      {phases.map((p,i)=><fieldset key={p.phase} disabled={busy} className="calendar-editor-fields"><legend>{translateLabel(p.phase)}</legend>
        <label>{t("Precision")}<select value={p.precision} onChange={e=>{const precision=e.target.value as ScheduleFields["precision"];patch(i,moveCyclePhaseStart({...p,precision,starts_at:"",ends_at:null},precision==="date"?p.starts_at.slice(0,10):""));}}><option value="date">{t("Date only")}</option><option value="minute">{t("UTC time")}</option></select></label>
        <label>{t("Starts (UTC)")}<input type={p.precision==="date"?"date":"datetime-local"} value={utcInput(p.starts_at,p.precision)} onChange={e=>{const starts_at=e.target.value?serializeTime(e.target.value,p.precision):"";patch(i,moveCyclePhaseStart(p,starts_at));}}/></label>
        <CalendarEndField value={p.ends_at} precision={p.precision} onChange={ends_at=>patch(i,{ends_at})}/>
        <label>{t("Confidence")}<select value={p.confidence} onChange={e=>patch(i,{confidence:e.target.value as ScheduleFields["confidence"]})}><option value="estimated">{t("Estimated")}</option><option value="confirmed">{t("Confirmed")}</option></select></label>
      </fieldset>)}
      {repeatError?<p role="alert">{displayError(repeatError)}</p>:cycles.length>1&&<div><h3>{t("Future cycles")}</h3><p>{kind==="svs"?t("Future phase dates remain estimates. Verify each local cycle."):t("Future legion battle times remain unconfirmed. Verify each local cycle.")}</p><ul>{cycles.slice(1).map((rows,i)=><li key={i}>{rows[0].starts_at} — {rows[rows.length-1].ends_at?calendarEndLabel(rows[rows.length-1].ends_at,rows[rows.length-1].precision):rows[rows.length-1].starts_at} · {t("Estimated")}</li>)}</ul></div>}
      <label className="calendar-checkbox"><input type="checkbox" disabled={busy||!!repeatError} checked={review===fingerprint} onChange={e=>setReview(e.target.checked?fingerprint:"")}/>{t("I reviewed all phases and their local dates")}</label>
    </div>}
    {error&&<p role="alert">{displayError(error)}</p>}
    <div className="calendar-controls"><button type="button" className="button button--primary" disabled={busy||!phases.length||review!==fingerprint||!!repeatError||effectiveCount>1&&interval===null||phases.some(p=>!p.starts_at)} onClick={()=>void save()}>{t("Save cycle")}</button><button type="button" className="button button--quiet" disabled={busy} onClick={()=>{if(allowNavigation())onClose();}}>{t("Close cycle editor")}</button></div>
  </section>;
}
export function CycleDetails({groupId,cycleId,onSelect,writable,onChanged}:{groupId:string;cycleId:string;onSelect:(row:CalendarOccurrence)=>void;writable:boolean;onChanged:(day?:string)=>void}){
  const [items,setItems]=useState<CalendarOccurrence[]|null>(null);
  const [series,setSeries]=useState<CycleSeries|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    api.calendarCycle(groupId,cycleId,controller.signal).then(r=>{if(!controller.signal.aborted){setItems(r.items);setSeries(r.series);}}).catch(()=>{if(!controller.signal.aborted)setError("Unable to load linked phases");});
    return ()=>controller.abort();
  },[groupId,cycleId]);
  return <section className="calendar-stage-timeline" aria-label={t("Linked event cycle")}><h3>{t("Linked event cycle")}</h3>{error?<p role="alert">{displayError(error)}</p>:!items?<p>{t("Loading phases…")}</p>:<div className="calendar-stage-tabs">{items.map(p=><button type="button" key={p.id} className="button button--quiet" onClick={()=>onSelect(p)}>{translateLabel(p.phase)} · {p.starts_at} · {p.schedule_status==="cancelled"?t("Cancelled"):translateLabel(p.confidence)}</button>)}</div>}{series&&<p>{t("Cycle schedule: {status} · Every {count} days",{status:translateLabel(series.status),count:series.interval_days})}</p>}{items&&writable&&<CycleReconcileEditor groupId={groupId} cycleId={cycleId} series={series} onChanged={onChanged}/>}</section>;
}
