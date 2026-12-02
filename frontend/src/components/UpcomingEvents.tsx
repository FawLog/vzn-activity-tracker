import {t,translateLabel} from "../lib/i18n";
import {displayError,displayUpcomingTiming} from "../lib/i18n/errors";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import {addDays,utcDay,type CalendarOccurrence} from "../lib/calendar";
import {upcomingEvents,upcomingTiming,upcomingCalendarUrl} from "../lib/upcoming-events";
import {gameEventTitle,gameEventForCalendar} from "../lib/game-event-catalog";
import {eventLabel,formatDate} from "../lib/format";
import {navigate} from "../lib/router";
import type {Alliance} from "../lib/types";
import {EventIcon} from "./EventIcon";
import {SectionHeader} from "./Page";

export function UpcomingEvents({groupId,alliances,selectedAllianceId,now}:{groupId:string;alliances:Alliance[];selectedAllianceId?:string;now:number}){
  const [retry,setRetry]=useState(0);
  const [loaded,setLoaded]=useState<{key:string;items:CalendarOccurrence[]}|null>(null);
  const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
  const today=utcDay(new Date(now));
  const key=groupId+"|"+today+"|"+retry;
  useEffect(()=>{
    const controller=new AbortController();
    api.calendar(groupId,today,addDays(today,7),controller.signal).then(r=>{if(!controller.signal.aborted)setLoaded({key,items:r.items});}).catch(e=>{if(!controller.signal.aborted)setFailure({key,message:e instanceof Error?e.message:"Unable to load schedule"});});
    return ()=>controller.abort();
  },[groupId,today,key]);
  const active=alliances.filter(a=>a.group_id===groupId&&a.status==="active");
  const primary=active.find(a=>a.id===selectedAllianceId&&a.alliance_type==="primary");
  const rows=(loaded?.key===key?loaded.items:[]).filter(r=>r.scope==="state"||r.alliance_id===primary?.id||r.event_type==="bear_trap");
  const list=primary?upcomingEvents(rows,now,groupId,new Set(active.map(a=>a.id)),new Set([primary.state_id])):[];
  const error=failure?.key===key?failure.message:"";
  return <section className="data-panel upcoming-events" aria-label={t("Upcoming events")}>
    <SectionHeader title={t("Upcoming events")} description={t("Next 7 UTC calendar days · Planned schedule")} action={<button className="button button--quiet" onClick={()=>navigate("/calendar")}>{t("Open calendar")}</button>}/>
    <div className="upcoming-controls"><button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>{t("Refresh schedule")}</button></div>
    {error?<p role="alert">{displayError(error)}</p>:loaded?.key!==key?<p>{t("Loading upcoming events…")}</p>:!list.length?<p>{t("No scheduled events in this period. Missing schedules do not mean no game events.")}</p>:<ul className="upcoming-list">{list.slice(0,6).map(r=><li key={r.id}><button className="upcoming-row" onClick={()=>navigate(upcomingCalendarUrl(r,now))}>
      <EventIcon eventType={r.event_type}/><span className="upcoming-name"><strong>{r.event_type.startsWith("game:")?(gameEventForCalendar(r.event_type)?gameEventTitle(gameEventForCalendar(r.event_type)!):eventLabel(r.event_type)):eventLabel(r.event_type)}</strong><small>{r.phase?translateLabel(r.phase)+" · ":""}{r.scope==="state"?t("State #")+r.state_id:(active.find(a=>a.id===r.alliance_id)?.tag??t("Alliance"))+" · #"+r.state_id}</small><small>{formatDate(r.starts_at)}{r.precision==="minute"?" · "+r.starts_at.slice(11,16)+" UTC":""}{r.review?" · "+t("Record: {publication}",{publication:translateLabel(r.review.publication)}):""}</small></span><span className="upcoming-time"><strong>{displayUpcomingTiming(upcomingTiming(r,now))}</strong><small className={r.confidence==="estimated"?"upcoming-estimated":"upcoming-confirmed"}>{t(r.confidence==="estimated"?"Estimated":"Confirmed")}</small></span>
    </button></li>)}</ul>}
    {list.length>6&&<p className="upcoming-more">{t("{count} more in calendar",{count:list.length-6})}</p>}
  </section>;
}
