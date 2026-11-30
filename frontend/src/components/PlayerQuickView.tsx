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
export function PlayerQuickView({groupId,activityPlayer,row,start,end,onClose}:{groupId:string;activityPlayer:ActivityPlayer;row?:OverallRow;start:string;end:string;onClose:()=>void}){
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
  <header className="quick-view-toolbar"><h2 id="quick-view-title">Player quick view</h2><div className="quick-view-actions"><button className="button button--primary" onClick={()=>{onClose();navigate("/players/"+encodeURIComponent(fid))}}><ExternalLink size={16}/>Full profile</button><button ref={closeButton} type="button" className="button button--quiet" aria-label="Close player quick view" onClick={onClose}><X size={20}/></button></div></header>
  <div className="quick-view-content">
   <div className="quick-view-identity"><PlayerAvatar url={player?.avatar_url??activityPlayer.avatar_url} large/><div><h3>{player?.nickname??activityPlayer.nickname??fid}</h3><p className="mono">ID {fid}</p><p className={player&&(!player.observed_alliance_name&&!player.primary_alliance_name||player.group_status==="unconfirmed")?"profile-affiliation-unconfirmed":undefined}>{player?(player.group_status==="unconfirmed"?"Unconfirmed alliance":player.observed_alliance_name??player.primary_alliance_name??"Alliance unconfirmed"):""}</p></div></div>
   {row?<section className="data-panel player-overall-panel"><div className="section-header"><div><h2>Overall activity</h2><p>{start} — {end} UTC · selected ranking scope · <span className={row.score===null?"player-evidence-unknown":row.provisional?"player-evidence-provisional":"player-evidence-covered"}>{row.score===null?"No score":row.provisional?"Provisional evidence":"Covered evidence"}</span></p></div></div><div className="profile-stats">
    <div className="player-metric-primary"><small>Activity score</small><strong>{row.score===null?"—":row.score.toFixed(1)}</strong></div><div className="player-metric-primary"><small>Coverage</small><strong>{row.coverageAvailable&&row.expected>0?`${row.observed}/${row.expected}`:"—"}</strong></div>
    <div><small>Attendance / registration</small><strong>{fmt(row.attendance)}</strong></div><div><small>Contribution</small><strong>{fmt(row.contribution)}</strong></div>
    <div><small>Reliability</small><strong>{fmt(row.reliability)}</strong></div><div><small>Missed / no-show</small><strong className={row.missed>0||row.noShows>0?"player-metric-attention":undefined}>{row.missed} / {row.noShows}</strong></div>
    <div><small>Excused / no duty</small><strong className={row.excused>0?"player-metric-excused":undefined}>{row.excused}</strong></div><div><small>Last activity</small><strong>{row.lastActivity??"—"}</strong></div>
   </div>
   <div className="history-list" aria-label="Score evidence breakdown">
    <div><strong>Attendance / registration · {row.knownAttendance} known</strong><span>Effective weight {fmt(row.effectiveWeights.attendance)}</span></div>
    <div><strong>Contribution · {row.contributionSamples} comparable events</strong><span>Effective weight {fmt(row.effectiveWeights.contribution)}</span></div>
    <div><strong>Reliability · {row.knownReliability}/{row.registeredReliability} registered legions known</strong><span>Effective weight {fmt(row.effectiveWeights.reliability)}</span></div>
    <div><strong>Personal eligibility</strong><span>{row.expected} confirmed eligible · {row.coverageExcused} excused / no duty · {row.unknown} unknown results · {row.unobserved} unobserved</span></div>
    <div><strong>Historical home</strong><span>{row.outside} outside · {row.unresolvedHome} unresolved ({row.unverifiedEvidence} with saved evidence)</span></div>
   </div>
   {row.reasons.length>0&&<div className="activity-explainer"><strong>Evidence limitations</strong><ul>{row.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul></div>}
   </section>:<p className="activity-explainer">Overall screening is not available for this player in the selected active roster. Historical event records remain available below.</p>}
   {error?<ErrorState message={error}/>:!player?<LoadingState label="Loading game profile"/>:<section className="data-panel player-game-panel"><div className="section-header"><div><h2>Game profile</h2><p>{player.stats_observed_at?"Updated "+formatTimestamp(player.stats_observed_at):"Latest available game data"}</p></div></div><div className="profile-stats">
    <div className="player-metric-primary"><small className="game-label"><Swords size={16} aria-hidden="true"/><span>Power</span></small><strong>{player.power?.toLocaleString()??"—"}</strong></div><div className="player-metric-primary"><small className="game-label"><Crosshair size={16} aria-hidden="true"/><span>Kills</span></small><strong>{player.kills?.toLocaleString()??"—"}</strong></div><div><small>Furnace</small><strong><FurnaceLevel level={player.furnace_level}/></strong></div><div><small>Alliance rank</small><strong className={"roster-rank roster-rank--"+formatAllianceRank(player.alliance_rank).toLowerCase()}>{formatAllianceRank(player.alliance_rank)}</strong></div><div><small>State</small><strong>{player.state_id??"—"}</strong></div><div><small>Alliance</small><strong>{player.observed_alliance_name??player.primary_alliance_name??"—"}</strong></div>
   </div></section>}
   <section className="data-panel"><div className="section-header"><div><h2>Foundry participation</h2><p>One attendance outcome per event; reliability per selected legion.</p></div></div><div className="profile-stats"><div><small>Registration rate</small><strong>{fmt(activityPlayer.metrics.foundry.registration?.rate??null)}</strong></div><div><small>Attendance</small><strong>{fmt(activityPlayer.metrics.foundry.attendance?.rate??null)}</strong></div><div><small>Missed without registration</small><strong className={(activityPlayer.metrics.foundry.missed_unregistered??0)>0?"player-metric-excused":undefined}>{activityPlayer.metrics.foundry.missed_unregistered??0}</strong></div><div><small>Legion no-shows</small><strong className={(activityPlayer.metrics.foundry.no_shows??0)>0?"player-metric-attention":undefined}>{activityPlayer.metrics.foundry.no_shows??0}</strong></div></div></section>
   <PlayerActivity groupId={groupId} fid={fid} range={{start,end}} onNavigate={onClose}/>
  </div>
 </dialog>;
}
