import {t} from "../lib/i18n";
import {useMemo,useState} from "react";
import type {Player} from "../lib/types";
import type {ReviewRow} from "../lib/ocrReview";
import type {BearOcrScope} from "../lib/bearCycle";
import {rankedPlayers,filterOcrPlayers} from "../lib/ocrMatching";
import {eventOcrHome,ocrContextCandidates,previousOcrNames} from "../lib/ocr-player-context";
import {PlayerAvatar} from "./PlayerAvatar";
import "./ocr-player-picker.css";

const eventHomeLabels={
 primary:"Primary alliance on event date",
 outside:"Outside primary alliance on event date",
 conflict:"Conflicting alliance history",
 unknown:"Alliance on event date unconfirmed",
} as const;
const displayName=(p:Player)=>p.nickname?.trim()||t("Nickname unconfirmed");

function CandidateIdentity({player,scope}:{player:Player;scope?:BearOcrScope}){
 const names=previousOcrNames(player);
 const home=eventOcrHome(player.fid,scope);
 return <><PlayerAvatar url={player.avatar_url}/><span className="ocr-candidate-text">
  <strong>{displayName(player)} · {player.fid}</strong>
  {names.length>0&&<small>{t("Previous names: {names}",{names:names.slice(0,3).join(", ")})}</small>}
  {player.primary_alliance_name&&<small>{t("Recorded home alliance: {alliance}",{alliance:player.primary_alliance_name})}</small>}
  {player.observed_alliance_name&&player.observed_alliance_name!==player.primary_alliance_name&&<small>{t("Last observed alliance: {alliance}",{alliance:player.observed_alliance_name})}</small>}
  {home&&<small>{t(eventHomeLabels[home])}</small>}
 </span></>;
}
export function OcrPlayerPicker({row,players,eventScope,onChoose}:{row:ReviewRow;players:Player[];eventScope?:BearOcrScope;onChoose:(fid:string)=>void}){
 const [query,setQuery]=useState("");
 const ordered=useMemo(()=>rankedPlayers(row.unreadableName?"":row.nickname,players),[row.nickname,row.unreadableName,players]);
 const searchable=useMemo(()=>ordered.map(player=>({...player,nickname_aliases:previousOcrNames(player)})),[ordered]);
 const filtered=filterOcrPlayers(query,searchable,row.fid);
 const searching=!!query.trim();
 const current=players.find(p=>p.fid===row.fid);
 const showComparisons=searching||row.match==="unknown"||row.match==="suggested"||!!row.unreadableName;
 const candidates=showComparisons?ocrContextCandidates(filtered,row.fid,row.nickname,!!row.unreadableName,searching):[];
 const choose=(fid:string)=>{onChoose(fid);setQuery("")};
 return <div className="ocr-player-picker">
   <label className="ocr-card-field">{t("Find player by name or FID")}<input type="search" aria-label={t("Search players for {player}",{player:row.nickname})} placeholder={t("Search name or FID")} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {row.remembered&&<small>{t("Previously confirmed OCR name")}</small>}
   <label className="ocr-card-field">{t("Player")}<select className={row.match==="suggested"?"ocr-match-warning":row.match==="unknown"?"ocr-match-unresolved":""} aria-label={t("Match {player}",{player:row.nickname})} value={row.fid} onChange={e=>choose(e.target.value)}><option value="">{t("Choose player")}</option>{filtered.map(p=><option key={p.fid} value={p.fid}>{[displayName(p),p.fid,p.primary_alliance_name??p.observed_alliance_name].filter(Boolean).join(" · ")}</option>)}</select></label>
   {current&&<div className="ocr-candidate-identity"><CandidateIdentity player={current} scope={eventScope}/></div>}
   {candidates.length>0&&<div className="ocr-candidate-list" role="group" aria-label={t("Compare player identities")}>
    {candidates.map(player=><button className="button button--quiet ocr-candidate-identity" key={player.fid} type="button" onClick={()=>choose(player.fid)}><CandidateIdentity player={player} scope={eventScope}/></button>)}
   </div>}
   {searching&&!candidates.length&&<small>{t("No other matching players.")}</small>}
 </div>;
}
