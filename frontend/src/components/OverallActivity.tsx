import {t,translateLabel,getLocale} from "../lib/i18n";
import {useState} from "react";
import {overallRows,sortOverall,type OverallSort} from "../lib/overall";
import type {AnalyticsReport} from "../lib/analytics";
import type {Alliance} from "../lib/types";
import {PlayerAvatar} from "./PlayerAvatar";
import {PlayerQuickView} from "./PlayerQuickView";
import {EmptyState} from "./Feedback";
import {SectionHeader} from "./Page";

const fmt=(n:number|null)=>n===null?"—":n.toLocaleString(undefined,{maximumFractionDigits:1})+"%";
export function OverallActivity({data,alliances,query}:{data:AnalyticsReport;alliances:Alliance[];query:string}){
 const [sort,setSort]=useState<OverallSort>("score"),[descending,setDescending]=useState(false);
 const [selected,setSelected]=useState<string|null>(null);
 const all=overallRows(data);
 const active=all.find(r=>r.player.fid===selected);
 const matches=all.filter(r=>((r.player.nickname??"")+" "+r.player.fid).toLowerCase().includes(query.trim().toLowerCase()));
 const rows=sortOverall(matches,sort,descending);
 const index=rows.findIndex(r=>r.player.fid===selected);
 const header=(label:string,key:OverallSort)=><th scope="col" aria-sort={sort===key?(descending?"descending":"ascending"):"none"}><button type="button" className="table-link rankings-sort" onClick={()=>{setDescending(sort===key?!descending:!["score","name","lastParticipation","attendance","reliability"].includes(key));setSort(key)}}>{translateLabel(label)}{sort===key?(descending?" ↓":" ↑"):""}</button></th>;
 return <>
 <section className="rankings-summary rankings-summary--overall" aria-label={t("Overall activity summary")}>
  <div className="rankings-summary-card"><small>{t("Active members")}</small><strong>{all.length.toLocaleString()}</strong></div>
  <div className="rankings-summary-card"><small>{t("Members with scores")}</small><strong className="ranking-scored-count">{all.filter(r=>r.score!==null).length.toLocaleString()}</strong></div>
  <div className="rankings-summary-card"><small>{t("No score")}</small><strong className="ranking-unscored-count">{all.filter(r=>r.score===null).length.toLocaleString()}</strong></div>
 </section>
 <div className="ranking-mobile-sort"><label>{t("Sort by")}<select aria-label={t("Sort by")} value={sort+":"+String(descending)} onChange={e=>{const [key,desc]=e.target.value.split(":");setSort(key as OverallSort);setDescending(desc==="true")}}>{([["score:false","Lowest activity score"],["score:true","Highest activity score"],["name:false","Name"],["attendance:false","Lowest attendance"],["reliability:false","Lowest reliability"],["missed:true","Most confirmed missed events"],["noShows:true","Most confirmed no-shows"],["excused:true","Excused / no duty"],["lastParticipation:false","Last actual attendance"]] as const).map(([v,l])=><option value={v} key={v}>{t(l)}</option>)}</select></label></div>
 {!rows.length?<EmptyState title={t("No matching active members")} description={t("Change the search or alliance scope.")}/>:<section className="data-panel data-panel--page rankings-panel rankings-panel--overall" aria-label={t("Overall ranking")}><SectionHeader title={t("Activity screening")} description={t("{shown} of {total} matching active members · {start} — {end} UTC",{shown:rows.length.toLocaleString(getLocale()),total:all.length.toLocaleString(getLocale()),start:data.start,end:data.end})}/><p className="rankings-scroll-hint">{t("Scroll sideways to compare dimensions. Player names stay visible.")}</p><div className="table-wrap rankings-table-scroll" role="region" aria-label={t("Scrollable overall ranking")} tabIndex={0}><table><thead><tr>{header("Player / ID","name")}<th>{t("Current alliance")}</th>{header("Activity score","score")}{header("Attendance / registration","attendance")}{header("Reliability","reliability")}{header("Missed","missed")}{header("No-show","noShows")}{header("Excused / no duty","excused")}{header("Last actual attendance","lastParticipation")}</tr></thead><tbody>{rows.map(r=><tr key={r.player.fid}><td><button className="table-link roster-player" aria-haspopup="dialog" onClick={()=>setSelected(r.player.fid)}><PlayerAvatar url={r.player.avatar_url}/><span>{r.player.nickname??r.player.fid}</span></button><small className="table-subline mono">{r.player.fid}</small></td><td>{alliances.find(a=>a.id===r.player.primary_alliance_id)?.tag??t("Unknown")}</td><td className="ranking-score-cell"><strong className="ranking-score-value">{r.score===null?"—":r.score.toFixed(1)}</strong>{r.score===null&&<small className="table-subline ranking-evidence-unknown">{t("No score")}</small>}<div className="ranking-mobile-summary"><span>{t("Attendance / registration")}: {fmt(r.attendance)} · {t("Reliability")}: {fmt(r.reliability)}</span><span>{t("Missed / no-show")}: {r.missed} / {r.noShows}</span><span>{t("Last actual attendance")}: {r.lastParticipation??"—"}</span></div></td><td>{fmt(r.attendance)}</td><td>{fmt(r.reliability)}</td><td className={r.missed?"activity-negative":""}>{r.missed}</td><td className={r.noShows?"activity-negative":""}>{r.noShows}</td><td className={r.excused?"activity-excused":undefined}>{r.excused}</td><td>{r.lastParticipation??"—"}</td></tr>)}</tbody></table></div></section>}
 <details className="activity-explainer rankings-method-details"><summary>{t("How the screening score works")}</summary><p>{t("Activity score: 70% participation / registration and 30% reliability. If a dimension has no results, the available dimension supplies the score. Unknown results and exemptions do not reduce it. A missing score is not zero.")}</p></details>
 {active&&<PlayerQuickView key={data.group_id+":"+active.player.fid} groupId={data.group_id} activityPlayer={active.player} row={active} start={data.start} end={data.end} onClose={()=>setSelected(null)} onPrevious={index>0?()=>setSelected(rows[index-1].player.fid):undefined} onNext={index>=0&&index+1<rows.length?()=>setSelected(rows[index+1].player.fid):undefined}/>}
 </>;
}
