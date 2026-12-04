import {translateLabel,getLocale} from "../lib/i18n";
import {t as trUi} from "../lib/i18n";
import { EventIcon } from "./EventIcon";
import {Share2} from "lucide-react";
import {ActivityReportDialog} from "./ActivityReportDialog";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import {eventNames,participationKinds,participationReport,period,type AnalyticsReport,type EventKind,type Counts} from "../lib/analytics";
import {battleParticipationEvents,bearParticipationCycles,championshipRegistrations,trend} from "../lib/dashboard";
import {PeriodSelect} from "./ActivityShared";
import {EmptyState,ErrorState,LoadingState} from "./Feedback";
import {navigate} from "../lib/router";

function TrendChart({data,kind}:{data:AnalyticsReport;kind:EventKind}){
 const points=trend(data,kind), known=points.filter(p=>p.value!==null);
 if(!known.length)return <p className="activity-explainer">{trUi("No known results for this dimension in the selected period.")}</p>;
 const percentage=kind!=="alliance_mobilization",max=percentage?100:Math.max(1,...known.map(p=>p.value??0)),w=620,h=200,l=62,r=20,t=20,b=34;
 const x=(i:number)=>l+(points.length===1?(w-l-r)/2:i*(w-l-r)/(points.length-1));
 const y=(v:number)=>h-b-v/max*(h-t-b);
 return <div className="analytics-trend"><svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={trUi(percentage?"Known outcome percentage by event":"Average recorded points by event")}>
 {[0,.25,.5,.75,1].map(v=><g key={v}><line className="grid-line" x1={l} x2={w-r} y1={y(v*max)} y2={y(v*max)}/><text x={l-7} y={y(v*max)+4} textAnchor="end">{percentage?Math.round(v*100)+"%":Math.round(v*max).toLocaleString(undefined,{notation:"compact"})}</text></g>)}
 {points.map((p,i)=>{const prev=points[i-1];return <g key={p.id}>{i>0&&prev.value!==null&&p.value!==null&&<line className="data-line" x1={x(i-1)} y1={y(prev.value)} x2={x(i)} y2={y(p.value)}/>}
 {p.value!==null&&<circle className="data-point" cx={x(i)} cy={y(p.value)} r={4}><title>{p.date}: {p.value.toLocaleString()}{percentage?"%":""} · {p.known} known samples</title></circle>}
 {(i===0||i===points.length-1||i%Math.max(1,Math.ceil(points.length/5))===0)&&<text x={x(i)} y={h-12} textAnchor="middle">{p.date.slice(5)}</text>}</g>})}</svg>
 <p className="activity-explainer">{trUi(percentage?"Known outcome rates; gaps indicate unavailable values.":"Average of recorded point samples, not full-alliance totals.")} {trUi("{known} of {total} events have chartable evidence.",{known:known.length,total:points.length})}</p>
 <details className="analytics-note"><summary>{trUi("Chart data")}</summary><div className="table-wrap"><table><thead><tr><th>{trUi("Date")}</th><th>{trUi(percentage?"Known rate":"Average recorded points")}</th><th>{trUi("Known samples")}</th></tr></thead><tbody>{points.map(p=><tr key={p.id}><td><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(p.id))}>{p.date}</button></td><td>{p.value===null?"—":p.value.toLocaleString()+(percentage?"%":"")}</td><td>{p.known}</td></tr>)}</tbody></table></div></details></div>
}
function Rate({counts:c,label}:{counts:Counts|undefined;label:"Registration"|"Attendance"}){
 const unknown=c?.unknown??0,excused=c?.excused??0;
 const knownOnly=unknown>0||excused>0;
 return <div className="participation-rate"><small className="participation-rate-label">{translateLabel(label)}</small><strong>{c?.rate==null?"—":c.rate.toLocaleString(getLocale(),{maximumFractionDigits:2})+"%"}</strong><span className="participation-rate-count">{c&&c.known>0?trUi(label==="Registration"?"{positive}/{known} registered":"{positive}/{known} attended",{positive:c.positive,known:c.known})+(knownOnly?trUi(" (known)"):""):trUi("No known outcomes")}</span>{knownOnly&&<span className="participation-rate-note">{[unknown>0?trUi("{count} unknown",{count:unknown}):"",excused>0?trUi("{count} excused",{count:excused}):""].filter(Boolean).join(" · ")}</span>}</div>;
}
function ChampionshipCard({data}:{data:AnalyticsReport}){
 const [latest,...previous]=championshipRegistrations(data);
 const dateLink=(event:ReturnType<typeof championshipRegistrations>[number])=><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(event.id))}>{event.date}</button>;
 return <div className="participation-championship" aria-label={trUi("Championship registration")}>
  <small className="game-label"><EventIcon eventType="alliance_championship"/><span>{trUi("Championship registration")}</span></small>
  {latest?<><div className="participation-cycle-header"><span>{trUi("Latest published championship")}</span>{dateLink(latest)}</div>
   <Rate counts={latest.registration} label="Registration"/>
   {previous.length>0&&<details className="participation-cycle-history"><summary>{trUi("Previous championships ({count})",{count:previous.length})}</summary><div className="participation-cycle-list">{previous.map(event=><div key={event.id} className="participation-cycle-row"><div>{dateLink(event)}</div><Rate counts={event.registration} label="Registration"/></div>)}</div></details>}
  </>:<span>{trUi("No published championships in this period")}</span>}
 </div>;
}
function BearCard({data,canReview}:{data:AnalyticsReport;canReview:boolean}){
 const cycles=bearParticipationCycles(data),latest=cycles[0],previous=cycles.slice(1);
 return <div className="participation-bear" aria-label={trUi("Bear Hunt participation")}>
  <small className="game-label"><EventIcon eventType="bear_trap"/><span>{trUi("Bear Hunt attendance")}</span></small>
  {latest?<><div className="participation-cycle-header"><span>{trUi("Latest published cycle")}</span><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(latest.id))}>{latest.date}</button></div>
  <div className="participation-bear-result"><Rate counts={latest.attendance} label="Attendance"/><div className="participation-bear-context"><span>{trUi("Primary alliance members")}</span><strong>{latest.eligible??"—"}</strong><span>{trUi(latest.traps===1?"{count} trap":"{count} traps",{count:latest.traps})} · {latest.complete?trUi("Complete cycle"):trUi("Partial cycle")}</span></div></div>
  {canReview&&latest.unresolved>0&&<span className="participation-warning">{trUi("{count} unresolved home records excluded",{count:latest.unresolved})}</span>}
  {previous.length>0&&<details className="participation-cycle-history"><summary>{trUi("Previous cycles ({count})",{count:previous.length})}</summary><div className="participation-cycle-list">{previous.map(c=><div key={c.id} className="participation-cycle-row"><div><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(c.id))}>{c.date}</button><span>{trUi("{count} primary members",{count:c.eligible??"—"})} · {trUi("{count} traps",{count:c.traps})} · {trUi(c.complete?"Complete":"Partial")}</span></div><div><strong>{c.attendance?.rate==null?"—":c.attendance.rate.toLocaleString(getLocale(),{maximumFractionDigits:2})+"%"}</strong><span>{c.attendance&&c.attendance.known>0?trUi("{positive}/{known} attended",{positive:c.attendance.positive,known:c.attendance.known})+(c.attendance.unknown+c.attendance.excused>0?trUi(" (known)"):""):trUi("No known outcomes")}</span>{(c.attendance?.unknown??0)+(c.attendance?.excused??0)>0&&<span>{[c.attendance?.unknown?trUi("{count} unknown",{count:c.attendance.unknown}):"",c.attendance?.excused?trUi("{count} excused",{count:c.attendance.excused}):""].filter(Boolean).join(" · ")}</span>}{canReview&&c.unresolved>0&&<span>{trUi("{count} unresolved home records",{count:c.unresolved})}</span>}</div></div>)}</div></details>}</>:<span>{trUi("No published Bear cycles in this period")}</span>}
 </div>;
}
function BattleCard({data,kind,canReview}:{data:AnalyticsReport;kind:"foundry"|"canyon";canReview:boolean}){
 const [latest,...previous]=battleParticipationEvents(data,kind);
 const result=(event:ReturnType<typeof battleParticipationEvents>[number])=>{
  const p=event.participation;
  return <><div className="participation-pair"><Rate counts={p?.registration} label="Registration"/><Rate counts={p?.attendance} label="Attendance"/></div>
   {!p?<span className="participation-warning">{trUi("No participation summary for this event")}</span>:canReview&&(p.conflicting_legions>0||p.unresolved_home>0)?<span className="participation-warning">{[
    p.conflicting_legions>0?trUi("{count} conflicting legion assignments",{count:p.conflicting_legions}):"",
    p.unresolved_home>0?trUi("{count} unresolved home records",{count:p.unresolved_home}):"",
    trUi("Review coverage")
   ].filter(Boolean).join(" · ")}</span>:null}</>;
 };
 const dateLink=(event:ReturnType<typeof battleParticipationEvents>[number])=><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(event.id))}>{event.date}</button>;
 return <div className="participation-battle" aria-label={translateLabel(eventNames[kind]+" participation")}>
  <small className="game-label"><EventIcon eventType={kind}/><span>{translateLabel(eventNames[kind])}</span></small>
  {latest?<><div className="participation-cycle-header"><span>{trUi("Latest published battle")}</span>{dateLink(latest)}</div>{result(latest)}
   {previous.length>0&&<details className="participation-cycle-history"><summary>{trUi("Previous battles ({count})",{count:previous.length})}</summary><div className="participation-cycle-list">{previous.map(event=><div key={event.id} className="participation-battle-history-row"><div className="participation-cycle-header">{dateLink(event)}</div>{result(event)}</div>)}</div></details>}
  </>:<span>{trUi("No published battles in this period")}</span>}
 </div>;
}
export function AllianceAnalytics({groupId,canReview}:{groupId:string;canReview:boolean}){
 const [days,setDays]=useState(30),[kind,setKind]=useState<EventKind>("bear_trap");
 const [exportOpen,setExportOpen]=useState(false);
 const [data,setData]=useState<AnalyticsReport|null>(null),[error,setError]=useState("");
 useEffect(()=>{let live=true;setData(null);setError("");const p=period(days);api.analytics(groupId,"",p.start,p.end).then(v=>{if(live)setData(participationReport(v))}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[groupId,days]);
 const exportButton=<button type="button" className="icon-button" title={trUi("Export activity report")} aria-label={trUi("Export activity report")} aria-haspopup="dialog" onClick={()=>setExportOpen(true)}><Share2 size={20}/></button>;
 return <section className="data-panel analytics-panel" aria-label={trUi("Latest event results")}>
   <div className="section-header"><div><h2>{trUi("Latest event results")}</h2><p>{trUi("Registration and attendance in the latest published events.")}</p></div>
     <div className="overview-result-actions"><button className="button button--quiet" onClick={()=>navigate("/activity")}>{trUi("Player activity →")}</button>{exportButton}</div>
   </div>
   <div className="activity-toolbar"><PeriodSelect days={days} onChange={setDays}/></div>
   {error?<ErrorState message={error}/>:!data?<LoadingState label={trUi("Loading alliance analytics")}/>:!data.published_events?<EmptyState compact title={trUi("No published events in this period")} description={trUi("Published results will appear here when reviewed by an officer.")}/>:<>
     <div className="analytics-summary participation-summary">
       <ChampionshipCard data={data}/><BearCard data={data} canReview={canReview}/>
       <BattleCard data={data} kind="foundry" canReview={canReview}/><BattleCard data={data} kind="canyon" canReview={canReview}/>
     </div>
     <details className="analytics-note"><summary>{trUi("How the numbers are counted")}</summary>
       <p className="activity-explainer">{trUi("Each result uses its own event roster. Unknown outcomes and excused absences are not included in the percentage.")}</p>
       <p className="activity-explainer">{trUi("The two legions count as one registration and one attendance opportunity per player per battle. Three Bear traps count as one attendance opportunity per primary member per cycle.")}</p>
       {canReview&&(data.coverage.events_without_sessions>0||data.events.some(event=>event.event_type==="bear_trap"&&event.unknown_home_players>0))&&<p className="activity-explainer">
         {data.coverage.events_without_sessions>0&&trUi("{count} events without session evidence.",{count:data.coverage.events_without_sessions})}{" "}
         {data.events.some(event=>event.event_type==="bear_trap"&&event.unknown_home_players>0)&&trUi("Bear player-cycle records with unknown historical affiliation excluded: {count}.",{count:data.events.filter(event=>event.event_type==="bear_trap").reduce((n,event)=>n+event.unknown_home_players,0)})}
       </p>}
     </details>
     <details className="analytics-note"><summary>{trUi("Trends by event type")}</summary>
       <div className="activity-toolbar"><label>{trUi("Event type")}<select aria-label={trUi("Event type")} value={kind} onChange={event=>setKind(event.target.value as EventKind)}>{participationKinds.map(key=><option key={key} value={key}>{translateLabel(eventNames[key])}</option>)}</select></label></div>
       <div className="section-header"><div><h3 className="game-label"><EventIcon eventType={kind}/><span>{trUi("{event} trend",{event:translateLabel(eventNames[kind])})}</span></h3></div></div>
       <TrendChart data={data} kind={kind}/>
     </details>
   </>}
   {exportOpen&&<ActivityReportDialog key={groupId} groupId={groupId} onClose={()=>setExportOpen(false)}/>}
 </section>
}
