import {translateLabel,getLocale} from "../lib/i18n";
import {t as trUi} from "../lib/i18n";
import { EventIcon } from "./EventIcon";
import {Share2} from "lucide-react";
import {ActivityReportDialog} from "./ActivityReportDialog";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import {eventName,eventNames,participationKinds,participationReport,period,type AnalyticsReport,type EventKind,type Counts} from "../lib/analytics";
import {allianceParticipation,bearParticipationCycles,championshipRegistrations,trend,heatCell,heatLabels,heatMarks,heatmapEvents,overallDistribution,foundryPerformance,type DashboardKind} from "../lib/dashboard";
import {PeriodSelect} from "./ActivityShared";
import {EmptyState,ErrorState,LoadingState} from "./Feedback";
import {navigate} from "../lib/router";
import {overallRows,sortOverall,type OverallRow} from "../lib/overall";
import {PlayerAvatar} from "./PlayerAvatar";
import {PlayerQuickView} from "./PlayerQuickView";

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
function FoundrySummary({data}:{data:AnalyticsReport}){
 const s=foundryPerformance(data),participation=allianceParticipation(data,"foundry");
 return <><div className="section-header"><div><h2 className="game-label"><EventIcon eventType="foundry"/><span>{trUi("Foundry performance")}</span></h2><p>{trUi("Verified legion outcomes · independent of Activity Score")}</p></div></div><div className="analytics-summary"><div><small>{trUi("Win rate")}</small><strong>{s.rate===null?"—":s.rate+"%"}</strong><span>{trUi("{wins} victories · {losses} defeats · {unknown} unknown",{wins:s.wins,losses:s.losses,unknown:s.unknown})}</span></div>{(["legion_1","legion_2"] as const).map(key=>{const x=s.byLegion[key];return <div key={key}><small>{translateLabel(key.replaceAll("_"," "))}</small><strong>{x.rate===null?"—":x.rate+"%"}</strong><span>{trUi("{wins}W / {losses}L · {unknown} unknown",{wins:x.wins,losses:x.losses,unknown:x.unknown})}</span></div>})}<div><small>{trUi("Attendance")}</small><strong>{participation.attendance.rate===null?"—":participation.attendance.rate+"%"}</strong><span>{trUi("{positive}/{known} known · {unknown} unknown",{positive:participation.attendance.positive,known:participation.attendance.known,unknown:participation.attendance.unknown})}</span></div><div><small>{trUi("Registration")}</small><strong>{participation.registration.rate===null?"—":participation.registration.rate+"%"}</strong><span>{trUi("{positive}/{known} known · {unknown} unknown",{positive:participation.registration.positive,known:participation.registration.known,unknown:participation.registration.unknown})}</span></div><div><small>{trUi("Missed without registration")}</small><strong>{s.missedUnregistered}</strong><span>{trUi("{count} missed after registration",{count:s.missedRegistered})}</span></div></div>{s.battles.length>0&&<div className="table-wrap"><table><thead><tr><th>{trUi("Date / Legion")}</th><th>{trUi("Opponent")}</th><th>{trUi("Team score")}</th><th>{trUi("Outcome")}</th></tr></thead><tbody>{s.battles.slice(-10).reverse().map(b=><tr key={b.eventId+":"+b.session_key}><td><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(b.eventId))}>{b.date} · {translateLabel(b.session_key.replaceAll("_"," "))}</button></td><td>{b.opponent_tag?"["+b.opponent_tag+"] ":""}{b.opponent_name??"—"}{b.opponent_state&&<small className="table-subline">#{b.opponent_state}</small>}</td><td>{b.own_score?.toLocaleString()??"—"} : {b.opponent_score?.toLocaleString()??"—"}</td><td className={b.outcome==="victory"?"activity-positive":b.outcome==="defeat"?"activity-negative":""}>{translateLabel(b.outcome??"Unknown")}</td></tr>)}</tbody></table></div>}</>;
}
function Rate({counts:c,label}:{counts:Counts|undefined;label:"Registration"|"Attendance"}){
 const unknown=c?.unknown??0,excused=c?.excused??0;
 const knownOnly=unknown>0||excused>0;
 return <div className="participation-rate"><small className="participation-rate-label">{translateLabel(label)}</small><strong>{c?.rate==null?"—":c.rate.toLocaleString(getLocale(),{maximumFractionDigits:2})+"%"}</strong><span className="participation-rate-count">{c&&c.known>0?trUi(label==="Registration"?"{positive}/{known} registered":"{positive}/{known} attended",{positive:c.positive,known:c.known})+(knownOnly?trUi(" (known)"):""):trUi("No known outcomes")}</span>{knownOnly&&<span className="participation-rate-note">{[unknown>0?trUi("{count} unknown",{count:unknown}):"",excused>0?trUi("{count} excused",{count:excused}):""].filter(Boolean).join(" · ")}</span>}</div>;
}
function ChampionshipCard({data}:{data:AnalyticsReport}){
 const [latest,...previous]=championshipRegistrations(data);
 const result=(event:ReturnType<typeof championshipRegistrations>[number])=><>
  <div className="participation-cycle-header"><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(event.id))}>{event.date}</button></div>
  <Rate counts={event.registration} label="Registration"/>
 </>;
 return <div aria-label={trUi("Championship registration")}>
  <small className="game-label"><EventIcon eventType="alliance_championship"/><span>{trUi("Championship registration")}</span></small>
  {latest?<><span>{trUi("Latest published championship")}</span>{result(latest)}
   {previous.length>0&&<details className="participation-cycle-history"><summary>{trUi("Previous championships ({count})",{count:previous.length})}</summary><div className="participation-cycle-list">{previous.map(event=><div key={event.id} className="participation-cycle-row">{result(event)}</div>)}</div></details>}
  </>:<span>{trUi("No published championships in this period")}</span>}
 </div>;
}
function BearCard({data}:{data:AnalyticsReport}){
 const cycles=bearParticipationCycles(data),latest=cycles[0],previous=cycles.slice(1);
 return <div className="participation-bear" aria-label={trUi("Bear Hunt participation")}>
  <small className="game-label"><EventIcon eventType="bear_trap"/><span>{trUi("Bear Hunt attendance")}</span></small>
  {latest?<><div className="participation-cycle-header"><span>{trUi("Latest published cycle")}</span><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(latest.id))}>{latest.date}</button></div>
  <div className="participation-bear-result"><Rate counts={latest.attendance} label="Attendance"/><div className="participation-bear-context"><span>{trUi("Primary alliance members")}</span><strong>{latest.eligible??"—"}</strong><span>{trUi(latest.traps===1?"{count} trap":"{count} traps",{count:latest.traps})} · {latest.complete?trUi("Complete cycle"):trUi("Partial cycle")}</span></div></div>
  {latest.unresolved>0&&<span className="participation-warning">{trUi("{count} unresolved home records excluded",{count:latest.unresolved})}</span>}
  {previous.length>0&&<details className="participation-cycle-history"><summary>{trUi("Previous cycles ({count})",{count:previous.length})}</summary><div className="participation-cycle-list">{previous.map(c=><div key={c.id} className="participation-cycle-row"><div><button className="table-link" onClick={()=>navigate("/events/"+encodeURIComponent(c.id))}>{c.date}</button><span>{trUi("{count} primary members",{count:c.eligible??"—"})} · {trUi("{count} traps",{count:c.traps})} · {trUi(c.complete?"Complete":"Partial")}</span></div><div><strong>{c.attendance?.rate==null?"—":c.attendance.rate.toLocaleString(getLocale(),{maximumFractionDigits:2})+"%"}</strong><span>{c.attendance&&c.attendance.known>0?trUi("{positive}/{known} attended",{positive:c.attendance.positive,known:c.attendance.known})+(c.attendance.unknown+c.attendance.excused>0?trUi(" (known)"):""):trUi("No known outcomes")}</span>{(c.attendance?.unknown??0)+(c.attendance?.excused??0)>0&&<span>{[c.attendance?.unknown?trUi("{count} unknown",{count:c.attendance.unknown}):"",c.attendance?.excused?trUi("{count} excused",{count:c.attendance.excused}):""].filter(Boolean).join(" · ")}</span>}{c.unresolved>0&&<span>{trUi("{count} unresolved home records",{count:c.unresolved})}</span>}</div></div>)}</div></details>}</>:<span>{trUi("No published Bear cycles in this period")}</span>}
 </div>;
}
function BattleCard({data,kind}:{data:AnalyticsReport;kind:"foundry"|"canyon"}){
 const p=allianceParticipation(data,kind);
 return <div className="participation-battle" aria-label={translateLabel(eventNames[kind]+" participation")}><small className="game-label"><EventIcon eventType={kind}/><span>{translateLabel(eventNames[kind])}</span></small><div className="participation-pair"><Rate counts={p.registration} label="Registration"/><Rate counts={p.attendance} label="Attendance"/></div>{p.events>1&&<span className="participation-battle-period">{trUi("{count} events · player-event counts",{count:p.events})}</span>}{(p.conflicts>0||p.unresolved>0||p.missing>0)&&<span className="participation-warning">{p.conflicts>0?trUi("{count} conflicting legion assignments",{count:p.conflicts})+" · ":""}{p.unresolved>0?trUi("{count} unresolved home records",{count:p.unresolved})+" · ":""}{p.missing>0?trUi("{count} events without participation summary",{count:p.missing})+" · ":""}{trUi("Review coverage")}</span>}</div>;
}
function OverallSummary({rows}:{rows:OverallRow[]}){
 const d=overallDistribution(rows);
 const max=Math.max(1,...d.bins.map(b=>b.count));
 return <div className="overall-overview-summary">
  <div className="overall-overview-totals"><div><small>{trUi("Active members")}</small><strong>{rows.length}</strong></div><div><small>{trUi("Members with scores")}</small><strong>{d.scored}</strong></div><div className="coverage-unknown"><small>{trUi("No score")}</small><strong>{d.unscored}</strong></div></div>
  {d.scored>0?<div className="overall-distribution" role="group" aria-label={trUi("Activity score distribution")}>{d.bins.map(b=><div key={b.label} className="overall-distribution-row"><span>{b.label}</span><div className="overall-distribution-track" aria-hidden="true"><div className="distribution-fill" style={{width:100*b.count/max+"%"}}/></div><strong>{b.count}</strong></div>)}</div>:<p className="activity-explainer">{trUi("No calculated scores for the selected active roster yet.")}</p>}
  <p className="activity-explainer">{trUi("Activity scores for the selected period. Missing results do not count as absences.")}</p>
 </div>;
}
export function AllianceAnalytics({groupId}:{groupId:string}){
 const [days,setDays]=useState(30),[kind,setKind]=useState<DashboardKind>("overall"),[query,setQuery]=useState(""),[limit,setLimit]=useState(50);
 const [selected,setSelected]=useState<string|null>(null);
 const [exportOpen,setExportOpen]=useState(false);
 const [data,setData]=useState<AnalyticsReport|null>(null),[error,setError]=useState("");
 useEffect(()=>{let live=true;setData(null);setError("");setSelected(null);const p=period(days);api.analytics(groupId,"",p.start,p.end).then(v=>{if(live)setData(participationReport(v))}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[groupId,days]);
 useEffect(()=>{setExportOpen(false)},[groupId]);
 const exportButton=<button type="button" className="icon-button" title={trUi("Export activity report")} aria-label={trUi("Export activity report")} aria-haspopup="dialog" onClick={()=>setExportOpen(true)}><Share2 size={20}/></button>;
 const events=data?heatmapEvents(data,kind):[];
 const overall=data?overallRows(data):[];
 const scores=new Map(overall.map(r=>[r.player.fid,r]));
 const active=data?.players.find(p=>p.fid===selected);
 const matches=(data?.players??[]).filter(p=>((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.trim().toLowerCase()));
 const order=new Map(sortOverall(overall,"score",false).map((r,i)=>[r.player.fid,i]));
 const players=kind==="overall"?[...matches].sort((a,b)=>(order.get(a.fid)??Infinity)-(order.get(b.fid)??Infinity)||(a.nickname??a.fid).localeCompare(b.nickname??b.fid)):matches;
 return <section className="data-panel analytics-panel"><div className="section-header"><div><h2>{trUi("Alliance activity")}</h2><p>{trUi("Published event evidence · independent dimensions")}</p></div><button className="button button--quiet" onClick={()=>navigate("/activity")}>{trUi("Player activity →")}</button></div>
 <div className="activity-toolbar"><PeriodSelect days={days} onChange={setDays}/></div>
 {error?<ErrorState message={error}/>:!data?<LoadingState label={trUi("Loading alliance analytics")}/>:!data.published_events?<><div className="section-header"><div><h2>{trUi("Overall activity")}</h2><p>{trUi("Export a custom period")}</p></div>{exportButton}</div><EmptyState compact title={trUi("No published events in this period")} description={trUi("Publish reviewed event results to populate charts and activity statistics.")}/></>:<>
 <div className="analytics-summary participation-summary"><div><small>{trUi("Published events")}</small><strong>{data.published_events}</strong><span>{trUi("{count} with session evidence",{count:data.coverage.events_with_sessions})}</span></div><ChampionshipCard data={data}/>
 <BearCard data={data}/>
 <BattleCard data={data} kind="foundry"/><BattleCard data={data} kind="canyon"/></div>
 <details className="analytics-note"><summary>{trUi("Data coverage")}</summary><p className="activity-explainer">{trUi("Participation cards use event-date primary membership or compatible reviewed roster, never the trap host. Percentages use known outcomes only; unknown and excused are excluded. Both legions are one registration and one attendance opportunity per player. Bear Hunt shows the latest published cycle within the selected period; previous cycles retain separate historical rosters. Three traps are one attendance opportunity per primary member in a cycle. Battle totals across multiple events are player-event counts, not distinct players. Mobilization is excluded from active analytics.")} {trUi("{count} events without session evidence.",{count:data.coverage.events_without_sessions})} {trUi("Bear player-cycle records with unknown historical affiliation excluded: {count}.",{count:data.events.filter(e=>e.event_type==="bear_trap").reduce((n,e)=>n+e.unknown_home_players,0)})}</p></details>
 <div className="activity-toolbar"><label>{trUi("Event type")}<select aria-label={trUi("Event type")} value={kind} onChange={e=>{setKind(e.target.value as DashboardKind);setLimit(50)}}><option value="overall">{trUi("Overall")}</option>{participationKinds.map(key=><option key={key} value={key}>{translateLabel(eventNames[key])}</option>)}</select></label></div>
 {kind==="foundry"&&<FoundrySummary data={data}/>}
 {kind==="overall"?<><div className="section-header"><div><h2>{trUi("Overall activity")}</h2><p>{trUi("Activity score distribution · current active members")}</p></div>{exportButton}</div><OverallSummary rows={overall}/></>:<><div className="section-header"><div><h2 className="game-label"><EventIcon eventType={kind}/><span>{trUi("{event} trend",{event:translateLabel(eventNames[kind])})}</span></h2><p>{trUi(kind==="alliance_mobilization"?"Average recorded points":kind==="alliance_championship"?"Registration among known outcomes":kind==="bear_trap"?"Attendance among known cycles":"Attendance among unique registered players with known outcomes")}</p></div></div><TrendChart data={data} kind={kind}/></>}
 <div className="section-header"><div><h2>{trUi("Activity heatmap")}</h2><p>{trUi(kind==="overall"?"Latest 40 published events across all supported types":"Latest 40 events of selected type")} · {trUi("one column per event")}</p></div></div>
 <p className="activity-explainer">{trUi(kind==="overall"?"Lowest Activity Score first; unscored and historical players last. Each event keeps its own evidence meaning: registration or attendance.":kind==="alliance_championship"?"Registration, not battle participation.":kind==="alliance_mobilization"?"Recorded results, not attendance.":kind==="bear_trap"?"One outcome per group Bear cycle.":"One participation outcome per event across both legions; conflicting historical records require review.")}</p>
 <div className="activity-toolbar"><label>{trUi("Find player")}<input value={query} onChange={e=>{setQuery(e.target.value);setLimit(50)}} placeholder={trUi("Nickname or ID")}/></label></div>
 <div className="analytics-legend">{Object.entries(heatLabels).map(([key,label])=><span key={key}><i className={"heat-"+key}/>{translateLabel(label)}</span>)}</div>
 {!events.length?<EmptyState compact title={trUi("No events of this type")} description={trUi("Select another event type or period.")}/>:!players.length?<EmptyState compact title={trUi("No matching players")} description={trUi("Change the search filter.")}/>:<><div className="table-wrap analytics-heatmap"><table><thead><tr><th>{trUi("Player")}</th>{kind==="overall"&&<th>{trUi("Activity score")}</th>}{events.map(e=><th key={e.id}><button className="table-link heatmap-event-link" title={translateLabel(eventName(e.event_type))+" · "+e.occurred_on} onClick={()=>navigate("/events/"+encodeURIComponent(e.id))}><EventIcon eventType={e.event_type}/>{kind==="overall"&&<span>{translateLabel(eventName(e.event_type))}</span>}<small>{e.occurred_on.slice(5)}</small></button></th>)}</tr></thead><tbody>{players.slice(0,limit).map(p=><tr key={p.fid}><td><button className="table-link roster-player" aria-haspopup="dialog" onClick={()=>setSelected(p.fid)}><PlayerAvatar url={p.avatar_url}/><span>{p.nickname??p.fid}</span></button></td>{kind==="overall"&&<td>{scores.get(p.fid)?.score?.toFixed(1)??"—"}</td>}{events.map(e=>{const cell=heatCell(e,p.fid);return <td key={e.id}><span className={"heat-cell heat-"+cell} title={translateLabel(heatLabels[cell])} aria-label={translateLabel(heatLabels[cell])}>{heatMarks[cell]}</span></td>})}</tr>)}</tbody></table></div>{players.length>limit&&<button className="button button--quiet analytics-more" onClick={()=>setLimit(n=>n+50)}>{trUi("Load more ({shown} of {total})",{shown:limit,total:players.length})}</button>}</>}
 </>}{exportOpen&&<ActivityReportDialog key={groupId} groupId={groupId} onClose={()=>setExportOpen(false)}/>} {data&&active&&<PlayerQuickView key={data.group_id+":"+active.fid} groupId={data.group_id} activityPlayer={active} row={scores.get(active.fid)} start={data.start} end={data.end} onClose={()=>setSelected(null)}/>}</section>
}
