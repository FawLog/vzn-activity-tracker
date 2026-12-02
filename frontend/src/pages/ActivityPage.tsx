import {t} from "../lib/i18n";
import { EventIcon } from "../components/EventIcon";
import {useEffect,useState} from "react";
import {PageHeader,SectionHeader} from "../components/Page";
import {ClipboardCheck, ListChecks, CircleAlert, Info} from "lucide-react";
import {EmptyState,ErrorState,LoadingState} from "../components/Feedback";
import {CountCell,PeriodSelect} from "../components/ActivityShared";
import {api} from "../lib/api";
import {compareCounts,participationReport,period,type AnalyticsReport,type ActivityPlayer} from "../lib/analytics";
import {useGroupContext} from "../lib/group-context";
import {PlayerAvatar} from "../components/PlayerAvatar";
import {PlayerQuickView} from "../components/PlayerQuickView";
import {overallRows} from "../lib/overall";
type Sort="name"|"bear"|"championship"|"foundry"|"canyon"|"noShows";
const noShows=(p:ActivityPlayer)=>p.metrics.foundry.no_shows!+p.metrics.canyon.no_shows!;
function compare(a:ActivityPlayer,b:ActivityPlayer,sort:Sort){
 if(sort==="bear")return compareCounts(a.metrics.bear_trap.attendance,b.metrics.bear_trap.attendance);
 if(sort==="championship")return compareCounts(a.metrics.alliance_championship.registration,b.metrics.alliance_championship.registration);
 if(sort==="foundry"||sort==="canyon")return compareCounts(a.metrics[sort].reliability,b.metrics[sort].reliability);
 if(sort==="noShows")return noShows(b)-noShows(a);
 return (a.nickname??a.fid).localeCompare(b.nickname??b.fid);
}
export function ActivityPage(){
 const {selectedGroup,alliances}=useGroupContext();
 const [days,setDays]=useState(30),[query,setQuery]=useState(""),[sort,setSort]=useState<Sort>("name");
 const [selected,setSelected]=useState<string|null>(null);
 const [data,setData]=useState<AnalyticsReport|null>(null),[error,setError]=useState("");
 const gid=selectedGroup?.id;
 useEffect(()=>{let live=true;setData(null);setError("");setSelected(null);if(gid){const p=period(days);api.analytics(gid,"",p.start,p.end).then(v=>{if(live)setData(participationReport(v))}).catch(e=>{if(live)setError(e.message)})}return()=>{live=false}},[gid,days]);
 const players=(data?.players??[]).filter(p=>((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>compare(a,b,sort)||(a.nickname??a.fid).localeCompare(b.nickname??b.fid));
 const active=data?.players.find(p=>p.fid===selected);
 const overall=active&&data?overallRows(data).find(r=>r.player.fid===active.fid):undefined;
 return <div className="page intelligence-page activity-page"><PageHeader title={t("Player activity")} description={t("Published evidence only. Registration, attendance, reliability and points remain separate.")}/>
 <div className="activity-toolbar activity-filter-panel" role="group" aria-label={t("Activity filters")}><PeriodSelect days={days} onChange={setDays}/><label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or ID")}/></label><label>{t("Sort by")}<select value={sort} onChange={e=>setSort(e.target.value as Sort)}><option value="name">{t("Name")}</option><option value="bear">{t("Bear attendance (lowest known)")}</option><option value="championship">{t("Championship (lowest known)")}</option><option value="foundry">{t("Foundry reliability (lowest known)")}</option><option value="canyon">{t("Canyon reliability (lowest known)")}</option><option value="noShows">{t("Most confirmed no-shows")}</option></select></label></div>
 {!gid?<EmptyState title={t("No group selected")} description={t("Select a group to see activity.")}/>:error?<ErrorState message={error}/>:!data?<LoadingState label={t("Loading activity")}/>:<>
 <section className="activity-coverage" aria-label={t("Evidence coverage")}>
  <div className="activity-coverage-card"><span className="activity-coverage-icon tone-blue"><ClipboardCheck size={21} aria-hidden="true"/></span><div><small>{t("Published events")}</small><strong>{data.published_events.toLocaleString()}</strong><span>{t("Primary alliance · {start} — {end} UTC",{start:data.start,end:data.end})}</span></div></div>
  <div className="activity-coverage-card"><span className={"activity-coverage-icon "+(data.coverage.events_with_sessions?"tone-green":"tone-neutral")}><ListChecks size={21} aria-hidden="true"/></span><div><small>{t("With session evidence")}</small><strong>{data.coverage.events_with_sessions.toLocaleString()}</strong><span>{t("Recorded sessions available")}</span></div></div>
  <div className="activity-coverage-card"><span className={"activity-coverage-icon "+(data.coverage.events_without_sessions?"tone-amber":"tone-neutral")}><CircleAlert size={21} aria-hidden="true"/></span><div><small>{t("Without session evidence")}</small><strong>{data.coverage.events_without_sessions.toLocaleString()}</strong><span>{t("Not counted as absences")}</span></div></div>
 </section>
 <div className="activity-evidence-note"><Info size={19} aria-hidden="true"/><div><strong>{t("How to read this report")}</strong><p>{t("Rates describe known outcomes only; missing records do not count as absences. Bear is counted once per cycle, including academy traps. Historical affiliation unknown: {count} player-cycle records (excluded from primary alliance Bear results).",{count:data.events.filter(e=>e.event_type==="bear_trap").reduce((n,e)=>n+e.unknown_home_players,0)})}</p></div></div>
 {!data.published_events?<EmptyState title={t("No published events in this period")} description={t("Activity statistics appear when reviewed results are published.")}/>:!players.length?<EmptyState title={t("No matching player records")} description={t("Change the filter or date period.")}/>:<section className="data-panel data-panel--page activity-report" aria-label={t("Player activity report")}><SectionHeader title={t("Activity by player")} description={t("{shown} of {total} matching player records · {start} — {end} UTC",{shown:players.length.toLocaleString(),total:data.players.length.toLocaleString(),start:data.start,end:data.end})}/><div className="activity-report-legend"><span><i className="activity-legend-positive"/>{t("Confirmed positive")}</span><span><i className="activity-legend-negative"/>{t("Confirmed negative")}</span><span><i className="activity-legend-excused"/>{t("Excused / no duty")}</span><span><i className="activity-legend-unknown"/>{t("Unknown")}</span><small>{t("Bars show known outcomes only.")}</small></div><p className="activity-scroll-hint">{t("Scroll sideways to compare event columns. Player names stay visible.")}</p><div className="table-wrap activity-report-scroll" role="region" aria-label={t("Scrollable activity table")} tabIndex={0}><table><thead><tr><th>{t("Player / ID")}</th><th>{t("Current alliance")}</th><th><span className="game-label"><EventIcon eventType="bear_trap"/><span>{t("Bear cycles")}</span></span></th><th><span className="game-label"><EventIcon eventType="alliance_championship"/><span>{t("Championship")}</span></span></th><th><span className="game-label"><EventIcon eventType="foundry"/><span>{t("Foundry attendance")}</span></span></th><th><span className="game-label"><EventIcon eventType="foundry"/><span>{t("Foundry reliability")}</span></span></th><th><span className="game-label"><EventIcon eventType="canyon"/><span>{t("Canyon reliability")}</span></span></th><th>{t("No-shows")}</th></tr></thead><tbody>{players.map(p=><tr key={p.fid}><td><button className="table-link roster-player" aria-haspopup="dialog" onClick={()=>setSelected(p.fid)}><PlayerAvatar url={p.avatar_url}/><span>{p.nickname??p.fid}</span></button><small className="table-subline mono">{p.fid}</small></td><td>{alliances.find(a=>a.id===p.primary_alliance_id)?.tag??<span className="activity-unknown">{t("Unknown")}</span>}</td><td><CountCell visual counts={p.metrics.bear_trap.attendance} positiveLabel="present"/></td><td><CountCell visual counts={p.metrics.alliance_championship.registration} positiveLabel="registered"/></td><td><CountCell visual counts={p.metrics.foundry.attendance} positiveLabel="present"/><small className="table-subline">{t("{unregistered} NR · {missed} NS events",{unregistered:p.metrics.foundry.missed_unregistered??0,missed:p.metrics.foundry.missed_registered??0})}</small></td><td><CountCell visual counts={p.metrics.foundry.reliability} positiveLabel="attended"/></td><td><CountCell visual counts={p.metrics.canyon.reliability} positiveLabel="attended"/></td><td className={noShows(p)>0?"activity-negative":""}>{p.metrics.foundry.reliability?.known||p.metrics.canyon.reliability?.known?noShows(p):"—"}</td></tr>)}</tbody></table></div></section>}</>}
 {data&&active&&<PlayerQuickView key={data.group_id+":"+active.fid} groupId={data.group_id} activityPlayer={active} row={overall} start={data.start} end={data.end} onClose={()=>setSelected(null)}/>}
 </div>
}
