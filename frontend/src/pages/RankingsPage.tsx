import {t} from "../lib/i18n";
import { EventIcon } from "../components/EventIcon";
import {useEffect,useState} from "react";
import {OverallActivity} from "../components/OverallActivity";
import {PlayerAvatar} from "../components/PlayerAvatar";
import {PageHeader,SectionHeader} from "../components/Page";
import {BarChart3, ClipboardCheck, CalendarCheck, ShieldCheck, Info} from "lucide-react";
import {EmptyState,ErrorState,LoadingState} from "../components/Feedback";
import {PeriodSelect} from "../components/ActivityShared";
import {api} from "../lib/api";
import {period,formatTotal,type AnalyticsReport} from "../lib/analytics";
import {options,rankingRows,sortRows,type Category,type Measure,type SortKey} from "../lib/rankings";
import {useGroupContext} from "../lib/group-context";
import {navigate} from "../lib/router";
type Tab=Category|"overall";
const labels:Record<Tab,string>={overall:"Overall",contribution:"Contribution",attendance:"Attendance",reliability:"Reliability"};
const categoryIcons={overall:BarChart3,contribution:ClipboardCheck,attendance:CalendarCheck,reliability:ShieldCheck};
const fmt=(v:string|number|null)=>v===null?"—":typeof v==="string"?formatTotal(v):v.toLocaleString(undefined,{maximumFractionDigits:2});
export function RankingsPage(){
 const {selectedGroup,alliances}=useGroupContext();
 const [category,setCategory]=useState<Tab>("overall"),[choice,setChoice]=useState(options.contribution[0].key),[measure,setMeasure]=useState<Measure>("total");
 const [days,setDays]=useState(30),[query,setQuery]=useState(""),[sort,setSort]=useState<SortKey>("rank"),[descending,setDescending]=useState(false);
 const [result,setResult]=useState<{key:string;data:AnalyticsReport}|null>(null),[failure,setFailure]=useState<{key:string;message:string}|null>(null);
 const gid=selectedGroup?.id;
 const key=JSON.stringify([gid,days]);
 useEffect(()=>{let live=true;if(gid){const p=period(days);api.analytics(gid,"",p.start,p.end).then(data=>{if(live)setResult({key,data})}).catch(e=>{if(live)setFailure({key,message:String(e.message)})})}return()=>{live=false}},[gid,days,key]);
 const data=result?.key===key?result.data:null,error=failure?.key===key?failure.message:"";
 const metricCategory=category==="overall"?"contribution":category;
 const option=options[metricCategory].find(o=>o.key===choice)??options[metricCategory][0];
 const eventCount=data?.events.filter(e=>e.event_type===option.event).length??0;
 const allRows=data?rankingRows(data,option,measure):[];
 const rows=sortRows(allRows.filter(r=>((r.player.nickname??"")+" "+r.player.fid).toLowerCase().includes(query.trim().toLowerCase())),sort,descending);
 const contribution=category==="contribution",reliability=category==="reliability";
 const header=(label:string,k:SortKey)=><th scope="col" aria-sort={sort===k?(descending?"descending":"ascending"):"none"}><button type="button" className="table-link rankings-sort" onClick={()=>{setDescending(sort===k?!descending:k!=="rank"&&k!=="name");setSort(k)}}>{label}{sort===k?(descending?" ↓":" ↑"):""}</button></th>;
 const changeCategory=(c:Tab)=>{setCategory(c);if(c!=="overall")setChoice(options[c][0].key);setSort("rank");setDescending(false)};
 return <div className="page intelligence-page rankings-page"><PageHeader title={t("Rankings")} description={t("Overall activity screening and separate leaderboards for contribution, participation and registered commitments.")}/>
 <div className="rankings-tabs" role="group" aria-label={t("Ranking category")}>{(Object.keys(labels) as Tab[]).map(c=>{const Icon=categoryIcons[c];return <button key={c} type="button" className={"button "+(c===category?"button--primary":"button--secondary")} aria-pressed={c===category} onClick={()=>changeCategory(c)}><Icon size={18} aria-hidden="true"/>{labels[c]}</button>})}</div>
 <div className="activity-toolbar rankings-filter-panel" role="group" aria-label={t("Ranking filters")}>{category!=="overall"&&<label><span className="game-label"><EventIcon eventType={option.event}/><span>{t("Event / metric")}</span></span><select value={option.key} onChange={e=>{setChoice(e.target.value);setSort("rank");setDescending(false)}}>{options[metricCategory].map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select></label>}<PeriodSelect days={days} onChange={setDays}/>{contribution&&<label>{t("Measure")}<select value={measure} onChange={e=>setMeasure(e.target.value as Measure)}><option value="total">{t("Total")}</option><option value="average">{t("Average per recorded result")}</option><option value="maximum">{t("Maximum")}</option></select></label>}<label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or ID")}/></label></div>
 {category!=="overall"&&<div className="rankings-method-note"><Info size={19} aria-hidden="true"/><div><strong>{t("How to read this ranking")}</strong><p className="activity-explainer">{contribution?"Ranks compare recorded results only, not effectiveness or attendance. Unrecorded results are not zero. SvS Preparation and Showdown are not available until their data is supported.":reliability?"Reliability is confirmed attendance after registration, per legion (main and substitute). No-shows require confirmed absence.":"Bear participation is counted once per group cycle; Championship measures registration, not battle performance. Foundry and Canyon attendance is per event; reliability remains per registered legion."} {!contribution&&"Partial evidence is shown without a rank; unknown and excused outcomes are excluded from the known rate."}</p></div></div>}
 {!gid?<EmptyState title={t("No group selected")} description={t("Select a group to view rankings.")}/>:error?<ErrorState message={error}/>:!data?<LoadingState label={t("Loading rankings")}/>:category==="overall"?<OverallActivity data={data} alliances={alliances} query={query}/>:!eventCount?<EmptyState title={t("No published events for this metric")} description={t("Select another event or period, or publish reviewed results.")}/>:<>
 <section className="rankings-summary rankings-summary--metric" aria-label={t("Metric coverage")}>
  <div className="rankings-summary-card"><small>{t("Published events")}</small><strong>{eventCount.toLocaleString()}</strong><span>{t("Selected metric and period")}</span></div>
  <div className="rankings-summary-card"><small>{t("Ranked players")}</small><strong className="ranking-evidence-covered">{allRows.filter(r=>r.rank!==null).length.toLocaleString()}</strong><span>{t("Eligible for this ranking")}</span></div>
  <div className="rankings-summary-card"><small>{t("Unranked players")}</small><strong className="ranking-evidence-unknown">{allRows.filter(r=>r.rank===null).length.toLocaleString()}</strong><span>{t("Insufficient evidence or no duty")}</span></div>
 </section>
 {option.event==="bear_trap"&&<p className="rankings-coverage-note">Unknown historical home: {data.events.filter(e=>e.event_type==="bear_trap").reduce((n,e)=>n+e.unknown_home_players,0)} player-cycle records (excluded from primary alliance results).</p>}
 {!rows.length?<EmptyState title={t("No matching players")} description={t("Change the search or period.")}/>:<section className="data-panel data-panel--page rankings-panel rankings-panel--metric" aria-label={t("Metric ranking")}><SectionHeader title={option.label} description={`${rows.length.toLocaleString()} of ${allRows.length.toLocaleString()} matching player records · ${data.start} — ${data.end} UTC`}/><p className="rankings-scroll-hint">{t("Scroll sideways to compare metrics. Rank and player stay visible.")}</p><div className="table-wrap rankings-table-scroll" role="region" aria-label={t("Scrollable metric ranking")} tabIndex={0}><table><thead><tr>{header("Rank","rank")}{header("Player / ID","name")}<th>{t("Current alliance")}</th>{contribution?<>{header(measure==="total"?"Total":measure==="average"?"Average":"Maximum","value")}{header("Recorded results","samples")}<th>{t("Observed events")}</th></>:<>{reliability&&header("Registered","registered")}{header(option.count==="registration"?"Registered":"Present","positive")}{header(reliability?"No-shows":option.count==="registration"?"Not registered":"Absent","negative")}{header("Known rate","value")}{header("Unknown / unobserved","unknown")}{header("Excused","excused")}<th>{t("Evidence")}</th></>}</tr></thead><tbody>{rows.map(r=><tr key={r.player.fid}><td className="ranking-rank-cell"><span className={r.rank===null?"ranking-evidence-unknown":"ranking-rank-value"}>{r.rank??"—"}</span></td><td><button className="table-link roster-player" onClick={()=>navigate("/players/"+encodeURIComponent(r.player.fid))}><PlayerAvatar url={r.player.avatar_url}/><span>{r.player.nickname??r.player.fid}</span></button><small className="table-subline mono">{r.player.fid}</small></td><td>{alliances.find(a=>a.id===r.player.primary_alliance_id)?.tag??"Unknown"}</td>{contribution?<><td className="ranking-metric-value">{fmt(r.value)}</td><td>{r.samples?.samples??0}</td><td>{r.metrics.observed_events}/{eventCount}</td></>:<>{reliability&&<td>{r.registered??"—"}</td>}<td className={r.counts?.positive?"activity-positive":""}>{r.counts?.positive??0}</td><td className={r.counts?.negative?"activity-negative":""}>{r.counts?.negative??0}</td><td className="ranking-metric-value">{r.value===null?"—":fmt(r.value)+"%"}<small className="table-subline">{r.counts?.known??0} known</small></td><td>{r.counts?.unknown??0}<small className="table-subline">{r.missing} unobserved events</small></td><td className={r.counts?.excused?"activity-excused":undefined}>{r.counts?.excused??0}</td><td><span className={"ranking-evidence-label "+(r.complete?"ranking-evidence-covered":r.counts?.known?"ranking-evidence-provisional":"ranking-evidence-unknown")}>{r.complete?"Covered":"Partial / no duty"}</span></td></>}</tr>)}</tbody></table></div></section>}
 </>}
 </div>
}
