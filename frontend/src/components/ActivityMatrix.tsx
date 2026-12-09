import {t,translateLabel} from "../lib/i18n";
import {useEffect,useRef,useState} from "react";
import {api} from "../lib/api";
import {navigate} from "../lib/router";
import {addDays} from "../lib/calendar";
import {eventName,participationKinds,type ActivityPlayer,type ActivityEntry} from "../lib/analytics";
import {personalCell,reviewState,matrixWeeks,type ReviewEvent,type ReviewState} from "../lib/activity-review";
import {EventIcon} from "./EventIcon";
import {PlayerAvatar} from "./PlayerAvatar";
import {OutcomeText} from "./ActivityShared";

const labels={positive:"Confirmed positive",negative:"Confirmed negative",unknown:"Unknown",excused:"Excused / no duty",mixed:"Conflicting evidence",recorded:"Recorded result",not_registered:"Not selected",no_show:"No-show",present_no_show:"Present and no-show",outside:"Outside alliance",unresolved:"Historical home unresolved",unobserved:"No event record"} as const satisfies Record<ReviewState,string>;
function cellLabel(state:ReviewState,kind:string){return kind==="alliance_championship"&&state==="positive"?t("Registered"):kind==="alliance_championship"&&state==="negative"?t("Not registered"):t(labels[state])}
const symbols:Record<ReviewState,string>={positive:"✓",negative:"×",unknown:"?",excused:"–",mixed:"!",recorded:"•",not_registered:"NR",no_show:"NS",present_no_show:"±",outside:"·",unresolved:"?",unobserved:"?"};
function CellDetail({groupId,event,player,onClose}:{groupId:string;event:ReviewEvent;player:ActivityPlayer;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null);
 const [detail,setDetail]=useState<{entry?:ActivityEntry;error?:boolean}|null>(null);
 const cell=personalCell(event,player.fid),state=reviewState(cell);
 useEffect(()=>{const el=ref.current!,previous=document.activeElement,overflow=document.body.style.overflow;el.showModal();document.body.style.overflow="hidden";close.current?.focus();return()=>{el.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})}},[]);
 useEffect(()=>{let live=true;api.playerActivity(groupId,player.fid,event.occurred_on,event.occurred_on).then(r=>{if(live)setDetail({entry:r.players.find(p=>p.fid===player.fid)?.history?.find(e=>e.event_id===event.id)})}).catch(()=>{if(live)setDetail({error:true})});return()=>{live=false}},[groupId,player.fid,event.id,event.occurred_on]);
 return <dialog ref={ref} className="player-quick-view player-dialog-theme matrix-detail" aria-labelledby="matrix-detail-title" onCancel={e=>{e.preventDefault();onClose()}}>
 <header className="quick-view-toolbar"><h2 id="matrix-detail-title">{t("Event participation evidence")}</h2><button ref={close} className="button button--quiet" onClick={onClose}>{t("Close")}</button></header>
 <div className="quick-view-content"><h3>{player.nickname??player.fid}</h3><p>{translateLabel(eventName(event.event_type))} · {event.occurred_on} UTC</p>
 <dl className="matrix-detail-facts"><dt>{t("Evidence")}</dt><dd>{cellLabel(state,event.event_type)}</dd><dt>{t("Historical home")}</dt><dd>{t(cell.home==="primary"?"Confirmed home":cell.home==="outside"?"Outside alliance":"Historical home unresolved")}</dd><dt>{t("Recorded result")}</dt><dd>{cell.recorded?cellLabel(cell.outcome,event.event_type):t("No event record")}</dd><dt>{t("Registration")}</dt><dd>{cell.registration?t(cell.registration==="positive"?"Registered":cell.registration==="negative"?(event.event_type==="alliance_championship"?"Not registered":"Not selected"):cell.registration==="excused"?"Excused / no duty":"Unknown"):"—"}</dd></dl>
 {event.event_type==="alliance_championship"&&<p>{t("Registration, not battle participation.")}</p>}
 {cell.partial_battle&&<p>{t("Incomplete Foundry / Canyon evidence")}</p>}
 {state==="not_registered"&&<p>{t("Not selected does not prove that a player never applied.")}</p>}
 {["unresolved","unknown","unobserved","mixed"].includes(state)&&<p>{t("Missing records do not imply absence.")}</p>}
 {!detail?<p role="status">{t("Loading event history")}</p>:detail.error?<p role="status">{t("Session evidence unavailable")}</p>:detail.entry?.sessions.length?<div className="matrix-session-list">{detail.entry.sessions.map(s=><section key={s.session_id}><strong>{translateLabel(s.session_key.replaceAll("_"," "))} · {s.started_at}</strong><p>{event.event_type!=="bear_trap"&&<>{t("Registration")}: <OutcomeText value={s.registration_outcome} registration/> · </>}{event.event_type!=="alliance_championship"&&<>{t("Attendance")}: <OutcomeText value={s.attendance_outcome}/></>}</p>{Object.entries(s.metrics).filter(([k])=>k!=="registration_value").map(([k,v])=><small key={k}>{translateLabel(k.replaceAll("_"," "))}: {v.toLocaleString()}</small>)}</section>)}</div>:<p>{t("No individual session details recorded")}</p>}
 <button className="button button--primary" onClick={()=>{onClose();navigate("/events/"+encodeURIComponent(event.id))}}>{t("Open event record")}</button></div></dialog>;
}
export function ActivityMatrix({groupId,events,players,onPlayer,initialWeek="latest"}:{groupId:string;events:ReviewEvent[];players:ActivityPlayer[];onPlayer:(fid:string)=>void;initialWeek?:"latest"|"all"}){
 const [kind,setKind]=useState("all"),[week,setWeek]=useState<string>(initialWeek);
 const [selected,setSelected]=useState<{event:ReviewEvent;player:ActivityPlayer}|null>(null);
 const filtered=events.filter(e=>kind==="all"||e.event_type===kind),weeks=matrixWeeks(filtered);
 const chosen=week==="all"?"all":weeks.includes(week)?week:weeks.at(-1)??"all";
 const index=weeks.indexOf(chosen);
 const visible=filtered.filter(e=>chosen==="all"||(e.occurred_on>=chosen&&e.occurred_on<=addDays(chosen,6)));
 return <><div className="activity-matrix-controls"><label>{t("Event type")}<select aria-label={t("Matrix event type")} value={kind} onChange={e=>{setKind(e.target.value);setWeek(initialWeek)}}><option value="all">{t("All events")}</option>{participationKinds.map(k=><option key={k} value={k}>{translateLabel(eventName(k))}</option>)}</select></label><label>{t("Week")}<select aria-label={t("Matrix week")} value={chosen} onChange={e=>setWeek(e.target.value)}><option value="all">{t("All weeks")}</option>{weeks.map(w=><option key={w} value={w}>{w} — {addDays(w,6)}</option>)}</select></label><button className="button button--quiet" disabled={index<=0} onClick={()=>setWeek(weeks[index-1])}>{t("Previous week")}</button><button className="button button--quiet" disabled={index<0||index>=weeks.length-1} onClick={()=>setWeek(weeks[index+1])}>{t("Next week")}</button></div>
 <div className="activity-matrix-legend">{(["positive","negative","not_registered","no_show","present_no_show","unknown","unobserved","unresolved","outside","excused","mixed"] as ReviewState[]).map(state=><span key={state}><i className={"activity-matrix-cell state-"+state}>{symbols[state]}</i>{t(labels[state])}</span>)}</div>
 <p className="activity-explainer">{t("Championship cells show registration only. Not selected does not prove that a player never applied. Unknown historical home is not a missed event.")}</p>
 {!visible.length?<p>{t("No matching events")}</p>:<div className="table-wrap activity-matrix-scroll" role="region" aria-label={t("Participation matrix")} tabIndex={0}><table><thead><tr><th scope="col">{t("Player / ID")}</th>{visible.map(e=><th key={e.id} scope="col"><span className="matrix-event-title" title={translateLabel(eventName(e.event_type))}><EventIcon eventType={e.event_type}/><small>{e.occurred_on.slice(5)}</small><span className="sr-only">{translateLabel(eventName(e.event_type))} {e.occurred_on}</span></span></th>)}</tr></thead><tbody>{players.map(p=><tr key={p.fid}><th scope="row"><button className="table-link roster-player" title={p.nickname??p.fid} aria-haspopup="dialog" onClick={()=>onPlayer(p.fid)}><PlayerAvatar url={p.avatar_url}/><span>{p.nickname??p.fid}</span></button></th>{visible.map(e=>{const cell=personalCell(e,p.fid),state=reviewState(cell),label=cellLabel(state,e.event_type)+(state==="unresolved"&&cell.recorded?" · "+cellLabel(cell.outcome,e.event_type):"");return <td key={e.id}><button className={"activity-matrix-cell state-"+state} title={label} aria-label={(p.nickname??p.fid)+" · "+translateLabel(eventName(e.event_type))+" · "+e.occurred_on+" · "+label} aria-haspopup="dialog" onClick={()=>setSelected({event:e,player:p})}>{symbols[state]}</button></td>})}</tr>)}</tbody></table></div>}
 {selected&&<CellDetail key={selected.event.id+":"+selected.player.fid} groupId={groupId} event={selected.event} player={selected.player} onClose={()=>setSelected(null)}/>}</>;
}
