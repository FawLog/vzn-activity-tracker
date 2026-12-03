import {useEffect,useState} from "react";
import {api} from "../lib/api";
import {t} from "../lib/i18n";
import {calendarRanges,calendarEvidence} from "../lib/activity-review";
import type {CalendarOccurrence} from "../lib/calendar";
import {useAuth} from "../lib/auth";
export function ActivityCalendarCoverage({groupId,start,end}:{groupId:string;start:string;end:string}){
 const {canEdit}=useAuth();
 const key=groupId+":"+start+":"+end;
 const [result,setResult]=useState<{key:string;rows?:CalendarOccurrence[];error?:boolean}|null>(null);
 useEffect(()=>{const abort=new AbortController();let live=true;async function run(){try{const rows:CalendarOccurrence[]=[];for(const range of calendarRanges(start,end)){const r=await api.calendar(groupId,range.start,range.end,abort.signal);if(!live)return;rows.push(...r.items)}if(live)setResult({key,rows})}catch{if(live)setResult({key,error:true})}}void run();return()=>{live=false;abort.abort()}},[key,groupId,start,end]);
 const current=result?.key===key?result:null;
 const counts=current?.rows?calendarEvidence(current.rows,start,end):null;
 return <section className="data-panel activity-calendar-coverage" aria-label={t("Calendar recording coverage")}><h2>{t("Calendar recording coverage")}</h2><p className="activity-explainer">{t("Elapsed confirmed schedule slots, not proof that events occurred. Multiple traps or legions can belong to one event. Only explicit result links are counted.")}</p>{current?.error?<p role="status">{t("Calendar coverage unavailable")}</p>:!counts?<p role="status">{t("Loading schedule")}</p>:<div className="activity-calendar-counts"><div><small>{t("Elapsed confirmed slots")}</small><strong>{counts.total}</strong></div><div><small>{t("Linked published results")}</small><strong>{counts.published}</strong></div>{canEdit&&<div><small>{t("Linked drafts")}</small><strong>{counts.drafts}</strong></div>}<div><small>{t(canEdit?"No linked record":"No visible published link")}</small><strong>{canEdit?counts.unlinked:counts.total-counts.published}</strong></div></div>}</section>;
}
