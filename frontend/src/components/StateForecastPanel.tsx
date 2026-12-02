import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useEffect,useState} from "react";
import {api,type StateCalendarProfile} from "../lib/api";
import {addDays,utcDay,type CalendarOccurrence} from "../lib/calendar";
import {catalogVersion,gameEvents,gameEventTitle} from "../lib/game-event-catalog";
import {progression,reviewRotation,type RotationForecast} from "../lib/state-rotation";
const label=(id:string)=>id.split("-").map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(" ");
type Data={profiles:StateCalendarProfile[];rows:CalendarOccurrence[];today:string};
export function StateForecastPanel({groupId,preferredState,writable,onClose,onReview}:{groupId:string;preferredState?:string;writable:boolean;onClose:()=>void;onReview:(forecast:RotationForecast)=>void}){
  const [data,setData]=useState<Data|null>(null);
  const [error,setError]=useState("");
  const [state,setState]=useState(preferredState??"");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController(),today=utcDay();
    setData(null);setError("");
    Promise.all([api.stateCalendarProfiles(groupId,controller.signal),api.calendar(groupId,addDays(today,-90),today,controller.signal),api.calendar(groupId,today,addDays(today,61),controller.signal)]).then(([profiles,past,future])=>{
      if(controller.signal.aborted)return;
      const primaryProfiles=profiles.items.filter(p=>p.state_id===preferredState);
      setData({profiles:primaryProfiles,rows:[...new Map([...past.items,...future.items].map(r=>[r.id,r])).values()],today});
      setState(primaryProfiles[0]?.state_id??"");
    }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Unable to load state forecast");});
    return ()=>controller.abort();
  },[groupId,retry,preferredState]);
  const profile=data?.profiles.find(p=>p.state_id===state);
  let progress:ReturnType<typeof progression>|null=null,reviews:ReturnType<typeof reviewRotation>=[],calculationError="";
  if(data&&profile?.opened_on){
    try{progress=progression(profile.opened_on,data.today);reviews=reviewRotation(data.rows,state,profile.opened_on,data.today);}
    catch(e){calculationError=e instanceof Error?e.message:"Invalid state date or reference data";}
  }
  const names=(ids:string[])=>ids.map(label).join(", ");
  return <section className="data-panel calendar-editor" aria-label={t("State progression and forecast")}>
    <div className="calendar-controls"><h2>{t("State progression and forecast")}</h2><button className="button button--quiet" onClick={onClose}>{t("Close forecast")}</button></div>
    <p>{t("Reference: Whiteout Survival Data {version}. All dates are estimates, not live in-game schedule data.",{version:catalogVersion})}</p>
    {error?<><p role="alert">{displayError(error)}</p><button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>{t("Retry forecast")}</button></>:!data?<p role="status">{t("Loading state forecast…")}</p>:<>
      <label>{t("State")}<select aria-label={t("Forecast state")} value={state} onChange={e=>setState(e.target.value)}>{data.profiles.map(p=><option key={p.state_id} value={p.state_id}>#{p.state_id}</option>)}</select></label>
      {!profile?.opened_on?<p>{t("State opening date unavailable. Set an opening date in Add event / Advanced settings before forecasting.")}</p>:<>
        <p>{t("Opened {date} · {source}",{date:profile.opened_on,source:profile.source==="manual"?t("Manual override"):"WhiteoutStats"})}{profile.last_status==="failed"?" · "+t("Latest provider refresh failed; using cached date"):""}</p>
        {calculationError&&<p role="alert">{displayError(calculationError)}</p>}
        {progress&&<><h3>{t("State day {day}",{day:progress.age})}</h3><p>{t("Reference hero generation: {generation}",{generation:progress.currentGeneration||t("Unknown")})}{progress.nextGeneration?" · "+t("Next: day {day}",{day:progress.nextGeneration.day}):""}</p>
          <h3>{t("Upcoming unlocks · next 60 days")}</h3>
          {progress.upcoming.length===0?<p>{t("No reference milestones within this window.")}</p>:<ul>{progress.upcoming.map(m=><li key={m.day}><strong>{t("{date} · Day {day} · Estimated",{date:m.date,day:m.day})}</strong>
            {m.heroIds.length>0&&<p>{t("Heroes")}: {names(m.heroIds)}</p>}{m.petIds.length>0&&<p>{t("Pets")}: {names(m.petIds)}</p>}{m.expertIds.length>0&&<p>{t("Experts")}: {names(m.expertIds)}</p>}{m.fireCrystalLevelIds.length>0&&<p>{t("Fire Crystal levels")}: {names(m.fireCrystalLevelIds)}</p>}{m.eventIds.length>0&&<p>{t("Events")}: {m.eventIds.map(id=>{const event=gameEvents.find(e=>e.id===id);return event?gameEventTitle(event):label(id)}).join(", ")}</p>}
            {m.unlocks.map((u,i)=><p key={i}>{translateLabel(u.name)}{u.requirement?" · "+translateLabel(u.requirement):""}</p>)}</li>)}</ul>}
          <h3>{t("Rotation suggestions · next 60 days")}</h3><p>{t("Uses confirmed state-level dates from the last 90 days. Existing upcoming or cancelled schedules take priority. No entries are created without review.")}</p>
          {reviews.map(r=><div key={r.type} className="calendar-repeat-summary"><strong>{translateLabel(r.name)}</strong>{r.forecast?<><p>{t("{date} · Estimated · {count} occurrences · every {days} days",{date:r.forecast.fields.starts_at,count:r.forecast.count,days:r.forecast.interval/1440})}</p><small>{t("Confirmed anchor: {date}",{date:r.forecast.anchor})}</small>{writable&&<button className="button button--quiet" onClick={()=>onReview(r.forecast!)}>{t("Review {event} forecast",{event:translateLabel(r.name)})}</button>}</>:<small>{translateLabel(r.reason??"")}</small>}</div>)}
          <small>{t("Castle, King of Icefield, Alliance Mobilization/Showdown and local alliance events need separately verified rotation rules. SvS preparation and battle forecasts are separate; verify the full cycle in game.")}</small>
        </>}
      </>}
    </>}
  </section>;
}
