import {useState} from "react";
import {api} from "../lib/api";
import {addDays, type CalendarOccurrence} from "../lib/calendar";
import {t,translateLabel} from "../lib/i18n";

export function WhiteoutFoundryPlan({groupId,row,onSaved}:{groupId:string;row:CalendarOccurrence;onSaved:()=>void}){
  const [day,setDay]=useState("");
  const [first,setFirst]=useState("");
  const [second,setSecond]=useState("");
  const [pending,setPending]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const end=row.ends_at;
  const last=end?.endsWith("T00:00Z")?addDays(end.slice(0,10),-1):end?.slice(0,10);
  return <form className="calendar-filter-panel" onSubmit={async e=>{
    e.preventDefault();
    if(pending)return;
    setError(null);
    setPending(true);
    try {
      await api.planWhiteoutFoundry(groupId,row.id,{battle_date:day,legion_1:first,legion_2:second||null});
      onSaved();
    } catch (e) {
      setError(e instanceof Error?translateLabel(e.message):t("Unable to save legion times"));
    } finally {setPending(false);}
  }}>
    <p>{t("WhiteoutStats supplies the state window. Enter your alliance’s actual battle times in UTC.")}</p>
    <label className="select-control">{t("Battle date")}<input type="date" min={row.starts_at.slice(0,10)} max={last} value={day} onChange={e=>setDay(e.target.value)} required disabled={pending}/></label>
    <label className="select-control">{t("Legion 1 · UTC")}<input type="time" value={first} onChange={e=>setFirst(e.target.value)} required disabled={pending}/></label>
    <label className="select-control">{t("Legion 2 · UTC (optional)")}<input type="time" value={second} onChange={e=>setSecond(e.target.value)} disabled={pending}/></label>
    {error&&<p role="alert">{error}</p>}
    <button className="button button--primary" disabled={pending}>{t("Save legion times")}</button>
  </form>;
}
