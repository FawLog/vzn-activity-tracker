import {t,translateLabel} from "../lib/i18n";
import {eventName,type ActivityPlayer} from "../lib/analytics";
import {personalCell,reviewState,type ReviewEvent,type ReviewState} from "../lib/activity-review";
import {EventIcon} from "./EventIcon";
import {PlayerAvatar} from "./PlayerAvatar";

const labels={positive:"Confirmed positive",negative:"Confirmed negative",unknown:"Unknown",excused:"Excused / no duty",mixed:"Conflicting evidence",recorded:"Recorded result",not_registered:"Not selected",no_show:"No-show",present_no_show:"Present and no-show",outside:"Outside alliance",unresolved:"Historical home unresolved",unobserved:"No event record"} as const satisfies Record<ReviewState,string>;
const symbols:Record<ReviewState,string>={positive:"✓",negative:"×",unknown:"?",excused:"–",mixed:"!",recorded:"•",not_registered:"NR",no_show:"NS",present_no_show:"±",outside:"·",unresolved:"?",unobserved:"?"};
export function ActivityMatrix({events,players,onPlayer}:{events:ReviewEvent[];players:ActivityPlayer[];onPlayer:(fid:string)=>void}){
 return <><div className="activity-matrix-legend">{(["positive","negative","not_registered","no_show","present_no_show","unknown","unobserved","unresolved","outside","excused"] as ReviewState[]).map(state=><span key={state}><i className={"activity-matrix-cell state-"+state}>{symbols[state]}</i>{t(labels[state])}</span>)}</div>
 <p className="activity-explainer">{t("Championship cells show registration only. Not selected does not prove that a player never applied. Unknown historical home is not a missed event.")}</p>
 <div className="table-wrap activity-matrix-scroll" role="region" aria-label={t("Participation matrix")} tabIndex={0}><table><thead><tr><th>{t("Player / ID")}</th>{events.map(e=><th key={e.id} scope="col"><span className="matrix-event-title" title={translateLabel(eventName(e.event_type))}><EventIcon eventType={e.event_type}/><small>{e.occurred_on.slice(5)}</small><span className="sr-only">{translateLabel(eventName(e.event_type))} {e.occurred_on}</span></span></th>)}</tr></thead><tbody>{players.map(p=><tr key={p.fid}><td><button className="table-link roster-player" onClick={()=>onPlayer(p.fid)}><PlayerAvatar url={p.avatar_url}/><span>{p.nickname??p.fid}</span></button></td>{events.map(e=>{const cell=personalCell(e,p.fid),state=reviewState(cell),label=t(labels[state])+(state==="unresolved"&&cell.recorded?" · "+t(labels[cell.outcome]):"");return <td key={e.id}><span className={"activity-matrix-cell state-"+state} title={label} aria-label={label}>{symbols[state]}</span></td>})}</tr>)}</tbody></table></div></>;
}
