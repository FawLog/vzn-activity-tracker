import {getLocale,t,translateLabel} from "../lib/i18n";
import {EventIcon} from "../components/EventIcon";
import {useEffect,useState} from "react";
import {OverallActivity} from "../components/OverallActivity";
import {PlayerAvatar} from "../components/PlayerAvatar";
import {PageHeader,SectionHeader} from "../components/Page";
import {BarChart3,ClipboardCheck,CalendarCheck,ShieldCheck} from "lucide-react";
import {EmptyState,ErrorState,LoadingState} from "../components/Feedback";
import {PeriodSelect} from "../components/ActivityShared";
import {api} from "../lib/api";
import {period,formatTotal,type AnalyticsReport} from "../lib/analytics";
import {minimumMetricSamples,options,primaryRankingReport,rankingRows,sortRows,type Category,type Measure,type RankRow,type SortKey} from "../lib/rankings";
import {useGroupContext} from "../lib/group-context";
import {PlayerQuickView} from "../components/PlayerQuickView";
import {overallRows} from "../lib/overall";

type Tab=Category|"overall";
const labels:Record<Tab,string>={attendance:"Attendance",reliability:"Reliability",contribution:"Contribution",overall:"Overall"};
const icons={overall:BarChart3,contribution:ClipboardCheck,attendance:CalendarCheck,reliability:ShieldCheck};
const fmt=(v:string|number|null)=>v===null?"—":typeof v==="string"?formatTotal(v):v.toLocaleString(getLocale(),{maximumFractionDigits:2});
const search=(r:RankRow,query:string)=>((r.player.nickname??"")+" "+r.player.fid).toLowerCase().includes(query.trim().toLowerCase());
export function RankingsPage(){
 const {selectedGroup,primaryAlliance}=useGroupContext();
 const [category,setCategory]=useState<Tab>("attendance"),[choice,setChoice]=useState(options.attendance[0].key),[measure,setMeasure]=useState<Measure>("total");
 const [days,setDays]=useState(30),[query,setQuery]=useState(""),[sort,setSort]=useState<SortKey>("rank"),[descending,setDescending]=useState(false);
 const [showUnranked,setShowUnranked]=useState(false),[selected,setSelected]=useState<string|null>(null);
 const [result,setResult]=useState<{key:string;data:AnalyticsReport}|null>(null),[failure,setFailure]=useState<{key:string;message:string}|null>(null);
 const gid=selectedGroup?.id;
 const key=JSON.stringify([gid,days]);
 useEffect(()=>{setSelected(null);let live=true;if(gid){const p=period(days);api.analytics(gid,"",p.start,p.end).then(data=>{if(live)setResult({key,data})}).catch(e=>{if(live)setFailure({key,message:String(e.message)})})}return()=>{live=false}},[gid,days,key]);
 const report=result?.key===key?result.data:null,error=failure?.key===key?failure.message:"";
 const data=report?primaryRankingReport(report,primaryAlliance?.id??report.alliance_id):null;
 const metricCategory=category==="overall"?"attendance":category;
 const option=options[metricCategory].find(o=>o.key===choice)??options[metricCategory][0];
 const eventCount=data?.events.filter(e=>e.event_type===option.event).length??0;
 const contribution=category==="contribution";
 const allRows=data?rankingRows(data,option,measure,minimumMetricSamples):[];
 const ranked=allRows.filter(r=>r.rank!==null);
 const rows=[...sortRows(ranked.filter(r=>search(r,query)),sort,descending),...(showUnranked?sortRows(allRows.filter(r=>r.rank===null&&search(r,query)),sort,descending):[])];
 const activeIndex=rows.findIndex(r=>r.player.fid===selected),active=activeIndex>=0?rows[activeIndex]:undefined;
 const activeOverall=active&&data?overallRows(data).find(r=>r.player.fid===active.player.fid):undefined;
 const header=(label:string,k:SortKey)=><th scope="col" aria-sort={sort===k?(descending?"descending":"ascending"):undefined}><button type="button" className="table-link rankings-sort" onClick={()=>{setDescending(sort===k?!descending:k!=="rank"&&k!=="name");setSort(k)}}>{translateLabel(label)}{sort===k?(descending?" ↓":" ↑"):""}</button></th>;
 const changeCategory=(c:Tab)=>{setSelected(null);setCategory(c);if(c!=="overall")setChoice(options[c][0].key);setSort("rank");setDescending(false);setShowUnranked(false)};
 const resultLabel=contribution?(measure==="total"?"Total":measure==="average"?"Average":"Maximum"):"Known rate";
 const rowValue=(r:RankRow)=>r.value===null?"—":contribution?fmt(r.value):fmt(r.value)+"%";
 const rowSample=(r:RankRow)=>contribution?(r.samples?.samples?r.samples.samples.toLocaleString(getLocale()):"—"):r.counts?.known?`${r.counts.positive} / ${r.counts.known}`:"—";
 const evidence=(r:RankRow)=>r.rank===null?t(r.value===null?"No recorded result":"Not enough data"):null;
 return <div className="page intelligence-page rankings-page"><PageHeader title={t("Rankings")} description={t("Explore participation, reliability and recorded game results for current alliance members.")}/>
 <div className="rankings-tabs" role="group" aria-label={t("Ranking category")}>{(Object.keys(labels) as Tab[]).map(c=>{const Icon=icons[c];return <button key={c} type="button" className={"button "+(c===category?"button--primary":"button--secondary")} aria-pressed={c===category} onClick={()=>changeCategory(c)}><Icon size={18} aria-hidden="true"/>{translateLabel(labels[c])}</button>})}</div>
 <div className="activity-toolbar rankings-filter-panel" role="group" aria-label={t("Ranking filters")}>
 {category!=="overall"&&<label><span className="game-label"><EventIcon eventType={option.event}/><span>{t("Event / metric")}</span></span><select value={option.key} onChange={e=>{setChoice(e.target.value);setSort("rank");setDescending(false);setSelected(null)}}>{options[metricCategory].map(o=><option key={o.key} value={o.key}>{translateLabel(o.label)}</option>)}</select></label>}
 <PeriodSelect days={days} onChange={setDays}/>
 {contribution&&<label>{t("Measure")}<select value={measure} onChange={e=>setMeasure(e.target.value as Measure)}><option value="total">{t("Total")}</option><option value="average">{t("Average per recorded result")}</option><option value="maximum">{t("Maximum")}</option></select></label>}
 <label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or ID")}/></label></div>
 {!gid?<EmptyState title={t("No group selected")} description={t("Select a group to view rankings.")}/>:error?<ErrorState message={error}/>:!data?<LoadingState label={t("Loading rankings")}/>:category==="overall"?<OverallActivity data={data} query={query}/>:!eventCount?<EmptyState title={t("No published events for this metric")} description={t("Select another event or period, or publish reviewed results.")}/>:<>
 <section className="data-panel data-panel--page rankings-panel rankings-panel--metric rankings-compact" aria-label={t("Metric ranking")}>
 <SectionHeader title={translateLabel(option.label)} description={t("Qualifying players: {ranked} of {total}",{ranked:ranked.length,total:allRows.length})}/>
 <div className="rankings-evidence-tools">
 {allRows.length>ranked.length&&<label className="rankings-evidence-toggle"><input type="checkbox" checked={showUnranked} onChange={e=>setShowUnranked(e.target.checked)}/>{t("Show players without a rank")} ({allRows.length-ranked.length})</label>}
 <div className="ranking-mobile-sort"><label>{t("Sort by")}<select aria-label={t("Metric sort order")} value={sort+":"+String(descending)} onChange={e=>{const [key,desc]=e.target.value.split(":");setSort(key as SortKey);setDescending(desc==="true")}}>{([["rank:false","Rank"],["name:false","Name"],["value:false","Lowest metric value"],["value:true","Highest metric value"]] as const).map(([v,l])=><option key={v} value={v}>{translateLabel(l)}</option>)}</select></label></div>
 </div>
 {!rows.length?<EmptyState title={t(!ranked.length&&!showUnranked?"No ranked players yet":"No matching players")} description={t(!ranked.length&&!showUnranked&&allRows.length?"Show players without a rank to see the available results.":"Change the search or period.")}/>:<div className="table-wrap rankings-table-scroll" role="region" aria-label={t("Scrollable metric ranking")} tabIndex={0}><table>
 <thead><tr>{header("Rank","rank")}{header("Player / ID","name")}{header(resultLabel,"value")}<th scope="col">{t("Sample size")}</th></tr></thead>
 <tbody>{rows.map(r=><tr data-ranked={r.rank!==null} key={r.player.fid}>
 <td className="ranking-rank-cell"><span className={r.rank===null?"ranking-evidence-unknown":"ranking-rank-value"}>{r.rank??"—"}</span></td>
 <td><button className="table-link roster-player" aria-haspopup="dialog" onClick={()=>setSelected(r.player.fid)}><PlayerAvatar url={r.player.avatar_url}/><span>{r.player.nickname||r.player.fid}</span></button>
 <div className="ranking-mobile-summary metric-mobile-summary"><strong>{r.rank!==null?"#"+r.rank+" · ":""}{rowValue(r)}</strong><span>{t("Sample size")}: {rowSample(r)}</span>{evidence(r)&&<span className={r.value===null?"ranking-evidence-unknown":"ranking-evidence-provisional"}>{evidence(r)}</span>}</div></td>
 <td><span className="ranking-metric-value">{rowValue(r)}</span>{evidence(r)&&<small className={"table-subline "+(r.value===null?"ranking-evidence-unknown":"ranking-evidence-provisional")}>{evidence(r)}</small>}</td>
 <td>{rowSample(r)}</td></tr>)}</tbody></table></div>}
 </section>
 <details className="activity-explainer rankings-method-details"><summary>{t("How to read this ranking")}</summary><p>{contribution?t("Recorded scores are not zero when missing."):category==="reliability"?t("Reliability is confirmed attendance after registration, per legion (main and substitute). No-shows require confirmed absence."):t("Bear participation is counted once per group cycle; Championship measures registration, not battle performance. Foundry and Canyon attendance is per event; reliability remains per registered legion.")}</p><p>{t("At least two known results are needed for a place in a metric ranking. Incomplete outcomes are shown without a rank.")} {!contribution&&t("Partial evidence is shown without a rank; unknown and excused outcomes are excluded from the known rate.")}</p></details>
 </>}
 {category!=="overall"&&data&&active&&<PlayerQuickView key={data.group_id+":"+active.player.fid} groupId={data.group_id} activityPlayer={active.player} row={activeOverall} start={data.start} end={data.end} onClose={()=>setSelected(null)} onPrevious={activeIndex>0?()=>setSelected(rows[activeIndex-1].player.fid):undefined} onNext={activeIndex+1<rows.length?()=>setSelected(rows[activeIndex+1].player.fid):undefined}/>}
 </div>
}
