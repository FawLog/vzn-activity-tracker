import {useEffect,useId,useState} from "react";
import {api} from "../lib/api";
import {t,translateLabel} from "../lib/i18n";
import {eventName} from "../lib/analytics";
import {navigate} from "../lib/router";
import {calendarRanges,elapsedSlots,slotStatus,type SlotStatus} from "../lib/activity-review";
import type {CalendarOccurrence} from "../lib/calendar";
import {useAuth} from "../lib/auth";
export function ActivityCalendarCoverage({groupId,start,end}:{groupId:string;start:string;end:string}){
 const {canEdit}=useAuth();
 const listId=useId();
 const [show,setShow]=useState<"all"|SlotStatus|"missing"|null>(null);
 const key=groupId+":"+start+":"+end;
 const [result,setResult]=useState<{key:string;rows?:CalendarOccurrence[];error?:boolean}|null>(null);
 useEffect(()=>{const abort=new AbortController();let live=true;async function run(){try{const rows:CalendarOccurrence[]=[];for(const range of calendarRanges(start,end)){const r=await api.calendar(groupId,range.start,range.end,abort.signal);if(!live)return;rows.push(...r.items)}if(live)setResult({key,rows})}catch{if(live)setResult({key,error:true})}}void run();return()=>{live=false;abort.abort()}},[key,groupId,start,end]);
 const current=result?.key===key?result:null;
 const slots=current?.rows?elapsedSlots(current.rows,start,end):null;
 const visible=slots?.filter(r=>show==="all"||show==="missing"&&(slotStatus(r)==="unlinked"||slotStatus(r)==="draft")||slotStatus(r)===show)??[];
 const categories=canEdit?["all","complete","partial","draft","unlinked"] as const:["all","complete","partial","missing"] as const;
 const labels={all:"Elapsed confirmed slots",complete:"Published · all review flags complete",partial:"Published · review incomplete",draft:"Linked drafts",unlinked:"No linked record",missing:"No visible published link"} as const;
 const count=(key:typeof categories[number])=>slots?.filter(r=>key==="all"||key==="missing"&&(slotStatus(r)==="unlinked"||slotStatus(r)==="draft")||slotStatus(r)===key).length??0;
 return <section className="data-panel activity-calendar-coverage" aria-label={t("Calendar recording coverage")}><h2>{t("Calendar recording coverage")}</h2><p className="activity-explainer">{t("Elapsed confirmed schedule slots, not proof that events occurred. Multiple traps or legions can belong to one event. Only explicit result links are counted.")}</p>{current?.error?<p role="status">{t("Calendar coverage unavailable")}</p>:!slots?<p role="status">{t("Loading schedule")}</p>:<><div className="activity-calendar-counts" role="group" aria-label={t("Calendar coverage categories")}>{categories.map(key=><button key={key} type="button" className="button button--quiet calendar-coverage-choice" aria-expanded={show===key} aria-controls={listId} onClick={()=>setShow(old=>old===key?null:key)}><small>{t(labels[key])}</small><strong>{count(key)}</strong></button>)}</div><div id={listId} hidden={!show}>{show&&<div className="calendar-coverage-list"><h3>{t(labels[show])}</h3>{!visible.length?<p>{t("No matching events")}</p>:visible.map(row=><button key={row.id} className="button button--quiet" onClick={()=>navigate("/calendar?"+new URLSearchParams({day:row.starts_at.slice(0,10),occurrence:row.id}))}><span>{translateLabel(eventName(row.event_type))}{row.phase?" · "+translateLabel(row.phase):""}<small>{row.starts_at.replace("T"," ").replace("Z"," UTC")}</small></span><small>{t(labels[!canEdit&&slotStatus(row)==="draft"?"missing":slotStatus(row)])}</small></button>)}</div>}</div></>}</section>;
}
