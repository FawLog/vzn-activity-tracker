import {t,translateLabel} from "../lib/i18n";
import {displayTrap} from "../lib/i18n/errors";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import type {ManualEvent} from "../lib/types";
import {CanyonSummaryView} from "./CanyonSummaryView";
import {FoundryReportView} from "./FoundryReportView";
import {ErrorState,LoadingState,EmptyState} from "./Feedback";

const labels:Record<string,string>={personal_points:"Personal points",damage:"Damage",rank:"Rank",points:"Points",missions_completed:"Completed",missions_accepted:"Accepted"};
const name=(value:string)=>value.replaceAll("_"," ").replace(/^./,s=>s.toUpperCase());
const metricsByType:Record<string,string[]>={foundry:["personal_points","rank"],canyon:["personal_points","rank"],bear_trap:["damage"],alliance_mobilization:["missions_completed","missions_accepted","points"],alliance_championship:[]};
export function PublishedEventResults({groupId,eventId}:{groupId:string;eventId:string}){
  const [event,setEvent]=useState<ManualEvent|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{let live=true;api.eventEditor(groupId,eventId).then(r=>{if(live)setEvent(r)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[groupId,eventId]);
  if(error)return <ErrorState message={error}/>;
  if(!event)return <LoadingState label={t("Loading published results")}/>;
  if(!event.sessions.length)return <EmptyState title={t("No session results")} description={t("No published session evidence is available.")}/>;
  const battle=event.event_type==="foundry"||event.event_type==="canyon";
  const registration=battle||event.event_type==="alliance_championship";
  const attendance=battle||event.event_type==="bear_trap";
  return <section className="data-panel data-panel--page published-results">
    <div className="section-header"><div><h2>{t("Published results")}</h2><p>{t("Reviewed event records · read-only")}</p></div></div>
    {event.sessions.map(s=>{
      const metrics=(metricsByType[event.event_type]??[]).filter(key=>s.rows.some(r=>r.metrics[key]!==undefined));
      const rows=[...s.rows].sort((a,b)=>(a.metrics.rank??Infinity)-(b.metrics.rank??Infinity)||((b.metrics.personal_points??b.metrics.damage??b.metrics.points??-1)-(a.metrics.personal_points??a.metrics.damage??a.metrics.points??-1))||a.nickname.localeCompare(b.nickname));
      return <section className="manual-review" key={s.id}><h3>{displayTrap(translateLabel(name(s.session_key)))}</h3>
        {s.foundry_details?.canyon_summary&&<CanyonSummaryView summary={s.foundry_details.canyon_summary}/>}
        {s.foundry_details?.foundry_report&&<FoundryReportView report={s.foundry_details.foundry_report}/>}
        {event.event_type==="foundry"&&s.foundry_details?.outcome&&<p>{translateLabel(name(s.foundry_details.outcome))} · {s.foundry_details.own_score?.toLocaleString()??"—"} / {s.foundry_details.opponent_score?.toLocaleString()??"—"}</p>}
        <p>{t("{count} reviewed rows",{count:s.rows.length})}{battle&&!s.results_complete&&<> · <span className="event-partial">{t("Partial ranking")}</span></>}</p>
        <div className="table-wrap"><table><thead><tr><th>{t("Player")}</th>{registration&&<th>{t("Registration")}</th>}{battle&&<th>{t("Role")}</th>}{attendance&&<th>{t("Recorded attendance")}</th>}{metrics.map(k=><th key={k} className="number-cell">{translateLabel(labels[k]??name(k))}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.fid}><td>{r.nickname}<small className="table-subline mono">{r.fid}</small></td>{registration&&<td><span className={"event-outcome event-outcome--"+r.registration}>{translateLabel(name(r.registration))}</span></td>}{battle&&<td>{r.role?translateLabel(name(r.role)):"—"}</td>}{attendance&&<td><span className={"event-outcome event-outcome--"+(r.attendance||"unknown")}>{r.attendance?translateLabel(name(r.attendance)):"—"}</span></td>}{metrics.map(k=><td className="number-cell" key={k}>{r.metrics[k]?.toLocaleString()??"—"}</td>)}</tr>)}</tbody></table></div>
      </section>
    })}
    {!!event.completion?.length&&<section className="manual-review"><h3>{t(event.event_type==="bear_trap"&&!event.bear_cycle_complete?"Recorded attendance (partial cycle)":"Final attendance")}</h3><div className="table-wrap"><table><thead><tr><th>{t("Player")}</th><th>{t("Outcome")}</th></tr></thead><tbody>{event.completion.map(r=><tr key={r.fid}><td>{r.nickname}</td><td><span className={"event-outcome event-outcome--"+r.outcome}>{translateLabel(({positive:"Present",negative:"Absent",excused:"Excused",no_duty:"No duty"} as Record<string,string>)[r.outcome]??name(r.outcome))}</span></td></tr>)}</tbody></table></div></section>}
  </section>;
}
