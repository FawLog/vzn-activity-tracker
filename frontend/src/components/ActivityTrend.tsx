import {t} from "../lib/i18n";
import type {AnalyticsReport,ActivityPlayer} from "../lib/analytics";
import {reviewEvents,weeklyActivity} from "../lib/activity-review";
export function ActivityTrend({report,player}:{report:AnalyticsReport;player:ActivityPlayer}){
 // Some legacy fixtures / payloads have no report dates. Do not invent dates.
 if(!report.start||!report.end)return null;
 const weeks=weeklyActivity(reviewEvents(report),player,report.start,report.end);
 const width=320,height=125,left=30,right=14,top=10,bottom=22,base=height-bottom;
 const x=(i:number)=>left+(width-left-right)*(weeks.length===1?.5:i/Math.max(1,weeks.length-1));
 const y=(rate:number)=>top+(base-top)*(1-rate/100);
 return <section className="player-activity-trend" aria-label={t("Participation trend")}><h3>{t("Participation trend")}</h3><p>{t("Weekly known participation / registration rate. Gaps mean insufficient evidence, not zero. At least three known outcomes per interval.")}</p>
 <svg role="img" aria-label={t("Weekly participation chart")} viewBox={`0 0 ${width} ${height}`} width="100%">
 {[0,50,100].map(v=><g key={v}><text x={left-5} y={y(v)+3} textAnchor="end" fill="currentColor" fontSize="9">{v}%</text><line x1={left} x2={width-right} y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".18"/></g>)}
 {weeks.map((w,i)=>w.rate!==null&&i>0&&weeks[i-1].rate!==null?<line key={w.start} x1={x(i-1)} x2={x(i)} y1={y(weeks[i-1].rate!)} y2={y(w.rate)} stroke="#83bdf9" strokeWidth="2"/>:null)}
 {weeks.map((w,i)=>w.rate===null?<text key={w.start} x={x(i)} y={base+13} textAnchor="middle" fill="currentColor" fontSize="10">?</text>:<circle key={w.start} cx={x(i)} cy={y(w.rate)} r="3" fill="#83bdf9"><title>{w.start} — {w.end}: {w.rate.toFixed(1)}%</title></circle>)}</svg>
 <details><summary>{t("Weekly evidence details")}</summary><div className="trend-week-list">{weeks.map(w=><div key={w.start}><span>{w.start} — {w.end}</span><strong>{w.rate===null?t("Insufficient evidence"):w.rate.toFixed(1)+"%"}</strong><small>{t("{count} known",{count:w.known})} · {t("{count} confirmed eligible",{count:w.expected})}</small></div>)}</div></details></section>;
}
