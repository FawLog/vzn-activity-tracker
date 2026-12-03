import {translateLabel} from "../lib/i18n";
import {t} from "../lib/i18n";
import { FurnaceLevel } from "./FurnaceLevel";
import { Swords, Crosshair } from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {X,ExternalLink} from "lucide-react";
import {api} from "../lib/api";
import {navigate} from "../lib/router";
import {formatAllianceRank,formatTimestamp} from "../lib/format";
import type {Player} from "../lib/types";
import type {OverallRow} from "../lib/overall";
import type {ActivityPlayer} from "../lib/analytics";
import {PlayerAvatar} from "./PlayerAvatar";
import {PlayerActivity} from "./PlayerActivity";
import {LoadingState,ErrorState} from "./Feedback";

const fmt=(n:number|null)=>n===null?"—":n.toFixed(1)+"%";
export function PlayerQuickView({groupId,activityPlayer,row,start,end,onClose,onPrevious,onNext}:{groupId:string;activityPlayer:ActivityPlayer;row?:OverallRow;start:string;end:string;onClose:()=>void;onPrevious?:()=>void;onNext?:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const [player,setPlayer]=useState<Player|null>(null),[error,setError]=useState("");
 const fid=activityPlayer.fid;
 useEffect(()=>{
  const el=dialog.current!;
  const previous=document.activeElement;
  const overflow=document.body.style.overflow;
  el.showModal();document.body.style.overflow="hidden";closeButton.current?.focus();
  return ()=>{if(el.open)el.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})};
 },[]);
 useEffect(()=>{let live=true;api.player(groupId,fid).then(p=>{if(live)setPlayer(p)}).catch(e=>{if(live)setError(String(e.message))});return()=>{live=false}},[groupId,fid]);
 return <dialog ref={dialog} className="player-quick-view player-dialog-theme" aria-labelledby="quick-view-title" onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose()}}}>
  <header className="quick-view-toolbar"><h2 id="quick-view-title">{t("Player quick view")}</h2><div className="quick-view-actions"><button className="button button--primary" onClick={()=>{onClose();navigate("/players/"+encodeURIComponent(fid))}}><ExternalLink size={16}/>{t("Full profile")}</button><button ref={closeButton} type="button" className="button button--quiet" aria-label={t("Close player quick view")} onClick={onClose}><X size={20}/></button></div></header>
  <div className="quick-view-content">
   {(onPrevious||onNext)&&<div className="calendar-controls"><button className="button button--quiet" disabled={!onPrevious} onClick={onPrevious}>{t("Previous player")}</button><button className="button button--quiet" disabled={!onNext} onClick={onNext}>{t("Next player")}</button></div>}
   <div className="quick-view-identity"><PlayerAvatar url={player?.avatar_url??activityPlayer.avatar_url} large/><div><h3>{player?.nickname??activityPlayer.nickname??fid}</h3><p className="mono">ID {fid}</p><p className={player&&(!player.observed_alliance_name&&!player.primary_alliance_name||player.group_status==="unconfirmed")?"profile-affiliation-unconfirmed":undefined}>{player?(player.group_status==="unconfirmed"?t("Unconfirmed alliance"):player.observed_alliance_name??player.primary_alliance_name??t("Alliance unconfirmed")):""}</p></div></div>
   {row?<section className="data-panel player-overall-panel"><div className="section-header"><div><h2>{t("Overall activity")}</h2><p>{start} — {end} UTC · {t("selected ranking scope")} · <span className={row.score===null?"player-evidence-unknown":row.provisional?"player-evidence-provisional":"player-evidence-covered"}>{t(row.score===null?"No score":row.provisional?"Provisional evidence":"Covered evidence")}</span></p></div></div><div className="profile-stats">
    <div className="player-metric-primary"><small>{t("Activity score")}</small><strong>{row.score===null?"—":row.score.toFixed(1)}</strong></div><div className="player-metric-primary"><small>{t("Coverage")}</small><strong>{row.coverageAvailable&&row.expected>0?`${row.observed}/${row.expected}`:"—"}</strong></div>
    <div><small>{t("Attendance / registration")}</small><strong>{fmt(row.attendance)}</strong></div>
    <div><small>{t("Reliability")}</small><strong>{fmt(row.reliability)}</strong></div><div><small>{t("Missed / no-show")}</small><strong className={row.missed>0||row.noShows>0?"player-metric-attention":undefined}>{row.missed} / {row.noShows}</strong></div>
    <div><small>{t("Excused / no duty")}</small><strong className={row.excused>0?"player-metric-excused":undefined}>{row.excused}</strong></div><div><small>{t("Last activity")}</small><strong>{row.lastActivity??"—"}</strong></div><div><small>{t("Last actual attendance")}</small><strong>{row.lastParticipation??"—"}</strong></div><div><small>{t("Last registration")}</small><strong>{row.lastRegistration??"—"}</strong></div>
   </div>
   <div className="history-list" aria-label={t("Score evidence breakdown")}>
    <div><strong>{t("Attendance / registration · {known} known",{known:row.knownAttendance})}</strong><span>{t("Effective weight {weight}",{weight:fmt(row.effectiveWeights.attendance)})}</span></div>
    <div><strong>{t("Reliability · {known}/{registered} registered legions known",{known:row.knownReliability,registered:row.registeredReliability})}</strong><span>{t("Effective weight {weight}",{weight:fmt(row.effectiveWeights.reliability)})}</span></div>
    <div><strong>{t("Personal eligibility")}</strong><span>{t("{expected} confirmed eligible · {excused} excused / no duty · {unknown} unknown results · {unobserved} unobserved",{expected:row.expected,excused:row.coverageExcused,unknown:row.unknown,unobserved:row.unobserved})}</span></div>
    <div><strong>{t("Historical home")}</strong><span>{t("{outside} outside · {unresolved} unresolved ({saved} with saved evidence)",{outside:row.outside,unresolved:row.unresolvedHome,saved:row.unverifiedEvidence})}</span></div>
   </div>
   {row.reasons.length>0&&<div className="activity-explainer"><strong>{t("Evidence limitations")}</strong><ul>{row.reasons.map(reason=><li key={reason}>{translateLabel(reason)}</li>)}</ul></div>}
   </section>:<p className="activity-explainer">{t("Overall screening is not available for this player in the selected active roster. Historical event records remain available below.")}</p>}
   {error?<ErrorState message={error}/>:!player?<LoadingState label={t("Loading game profile")}/>:<section className="data-panel player-game-panel"><div className="section-header"><div><h2>{t("Game profile")}</h2><p>{player.stats_observed_at?t("Updated {date}",{date:formatTimestamp(player.stats_observed_at)}):t("Latest available game data")}</p></div></div><div className="profile-stats">
    <div className="player-metric-primary"><small className="game-label"><Swords size={16} aria-hidden="true"/><span>{t("Power")}</span></small><strong>{player.power?.toLocaleString()??"—"}</strong></div><div className="player-metric-primary"><small className="game-label"><Crosshair size={16} aria-hidden="true"/><span>{t("Kills")}</span></small><strong>{player.kills?.toLocaleString()??"—"}</strong></div><div><small>{t("Furnace")}</small><strong><FurnaceLevel level={player.furnace_level}/></strong></div><div><small>{t("Alliance rank")}</small><strong className={"roster-rank roster-rank--"+formatAllianceRank(player.alliance_rank).toLowerCase()}>{formatAllianceRank(player.alliance_rank)}</strong></div><div><small>{t("State")}</small><strong>{player.state_id??"—"}</strong></div><div><small>{t("Alliance")}</small><strong>{player.observed_alliance_name??player.primary_alliance_name??"—"}</strong></div>
   </div></section>}
   <section className="data-panel"><div className="section-header"><div><h2>{t("Foundry participation")}</h2><p>{t("One attendance outcome per event; reliability per selected legion.")}</p></div></div><div className="profile-stats"><div><small>{t("Registration rate")}</small><strong>{fmt(activityPlayer.metrics.foundry.registration?.rate??null)}</strong></div><div><small>{t("Attendance")}</small><strong>{fmt(activityPlayer.metrics.foundry.attendance?.rate??null)}</strong></div><div><small>{t("Missed without registration")}</small><strong className={(activityPlayer.metrics.foundry.missed_unregistered??0)>0?"player-metric-excused":undefined}>{activityPlayer.metrics.foundry.missed_unregistered??0}</strong></div><div><small>{t("Legion no-shows")}</small><strong className={(activityPlayer.metrics.foundry.no_shows??0)>0?"player-metric-attention":undefined}>{activityPlayer.metrics.foundry.no_shows??0}</strong></div></div></section>
   <PlayerActivity groupId={groupId} fid={fid} range={{start,end}} onNavigate={onClose}/>
  </div>
 </dialog>;
}
