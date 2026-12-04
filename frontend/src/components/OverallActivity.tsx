import {t,translateLabel,getLocale} from "../lib/i18n";
import {useState} from "react";
import {overallRows,sortOverall,type OverallSort} from "../lib/overall";
import {overallRankingPositions} from "../lib/rankings";
import type {AnalyticsReport} from "../lib/analytics";
import {PlayerAvatar} from "./PlayerAvatar";
import {PlayerQuickView} from "./PlayerQuickView";
import {EmptyState} from "./Feedback";
import {SectionHeader} from "./Page";

export function OverallActivity({data,query}:{data:AnalyticsReport;query:string}){
 const [sort,setSort]=useState<OverallSort>("score"),[descending,setDescending]=useState(true);
 const [showUnranked,setShowUnranked]=useState(false),[selected,setSelected]=useState<string|null>(null);
 const all=overallRows(data);
 const positions=overallRankingPositions(all);
 const matches=all.filter(r=>((r.player.nickname??"")+" "+r.player.fid).toLowerCase().includes(query.trim().toLowerCase()));
 const rows=[...sortOverall(matches.filter(r=>positions.has(r.player.fid)),sort,descending),...(showUnranked?sortOverall(matches.filter(r=>!positions.has(r.player.fid)),sort,descending):[])];
 const index=rows.findIndex(r=>r.player.fid===selected),active=rows[index];
 const header=(label:string,key:OverallSort)=><th scope="col" aria-sort={sort===key?(descending?"descending":"ascending"):undefined}><button type="button" className="table-link rankings-sort" onClick={()=>{setDescending(sort===key?!descending:key!=="name");setSort(key)}}>{translateLabel(label)}{sort===key?(descending?" ↓":" ↑"):""}</button></th>;
 return <>
 <section className="data-panel data-panel--page rankings-panel rankings-panel--overall rankings-compact" aria-label={t("Overall ranking")}>
 <SectionHeader title={t("Top overall activity")} description={t("Qualifying players: {ranked} of {total}",{ranked:positions.size,total:all.length})}/>
 <div className="rankings-evidence-tools">{all.length>positions.size&&<label className="rankings-evidence-toggle"><input type="checkbox" checked={showUnranked} onChange={e=>setShowUnranked(e.target.checked)}/>{t("Show players without a rank")} ({all.length-positions.size})</label>}
 <div className="ranking-mobile-sort"><label>{t("Sort by")}<select aria-label={t("Sort by")} value={sort+":"+String(descending)} onChange={e=>{const [key,desc]=e.target.value.split(":");setSort(key as OverallSort);setDescending(desc==="true")}}>{([["score:true","Highest activity score"],["score:false","Lowest activity score"],["name:false","Name"]] as const).map(([v,l])=><option value={v} key={v}>{t(l)}</option>)}</select></label></div></div>
 {!rows.length?<EmptyState title={t(!positions.size&&!showUnranked?"No ranked players yet":"No matching active members")} description={t(!positions.size&&!showUnranked&&all.length?"Show players without a rank to see the available results.":"Change the search or period.")}/>:<div className="table-wrap rankings-table-scroll" role="region" aria-label={t("Scrollable overall ranking")} tabIndex={0}><table>
 <thead><tr><th scope="col">{t("Rank")}</th>{header("Player / ID","name")}{header("Activity score","score")}<th scope="col">{t("Sample size")}</th></tr></thead>
 <tbody>{rows.map(r=>{
 const rank=positions.get(r.player.fid),score=r.score?.toFixed(1)??"—";
 const evidence=rank===undefined?t(r.score===null?"No score":"Not enough data"):null;
 const sample=<>{t("Attendance / registration")}: {r.knownAttendance.toLocaleString(getLocale())}<br/>{t("Reliability")}: {r.knownReliability.toLocaleString(getLocale())}</>;
 return <tr data-ranked={rank!==undefined} key={r.player.fid}>
 <td className="ranking-rank-cell"><span className={rank===undefined?"ranking-evidence-unknown":"ranking-rank-value"}>{rank??"—"}</span></td>
 <td><button className="table-link roster-player" aria-haspopup="dialog" onClick={()=>setSelected(r.player.fid)}><PlayerAvatar url={r.player.avatar_url}/><span>{r.player.nickname||r.player.fid}</span></button>
 <div className="ranking-mobile-summary"><strong>{rank!==undefined?"#"+rank+" · ":""}{t("Activity score")}: {score}</strong><span>{sample}</span>{evidence&&<span className={r.score===null?"ranking-evidence-unknown":"ranking-evidence-provisional"}>{evidence}</span>}</div></td>
 <td className="ranking-score-cell"><strong className="ranking-score-value">{score}</strong>{evidence&&<small className={"table-subline "+(r.score===null?"ranking-evidence-unknown":"ranking-evidence-provisional")}>{evidence}</small>}</td>
 <td>{sample}</td></tr>})}</tbody></table></div>}
 </section>
 <details className="activity-explainer rankings-method-details"><summary>{t("How the screening score works")}</summary><p>{t("Activity score: 70% participation / registration and 30% reliability. If a dimension has no results, the available dimension supplies the score. Unknown results and exemptions do not reduce it. A missing score is not zero.")}</p><p>{t("Partial evidence is shown without a rank; unknown and excused outcomes are excluded from the known rate.")}</p></details>
 {active&&<PlayerQuickView key={data.group_id+":"+active.player.fid} groupId={data.group_id} activityPlayer={active.player} row={active} start={data.start} end={data.end} onClose={()=>setSelected(null)} onPrevious={index>0?()=>setSelected(rows[index-1].player.fid):undefined} onNext={index+1<rows.length?()=>setSelected(rows[index+1].player.fid):undefined}/>}
 </>;
}
