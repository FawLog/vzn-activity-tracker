import {t} from "../lib/i18n";
import {useMemo,useState} from "react";
import type {Player} from "../lib/types";
import type {ReviewRow} from "../lib/ocrReview";
import {rankedPlayers,filterOcrPlayers} from "../lib/ocrMatching";

export function OcrPlayerPicker({row,players,onChoose}:{row:ReviewRow;players:Player[];onChoose:(fid:string)=>void}){
 const [query,setQuery]=useState("");
 const ordered=useMemo(()=>rankedPlayers(row.unreadableName?"":row.nickname,players),[row.nickname,row.unreadableName,players]);
 const filtered=filterOcrPlayers(query,ordered,row.fid);
 return <div className="ocr-player-picker">
   <label className="ocr-card-field">{t("Find player by name or FID")}<input type="search" aria-label={t("Search players for {player}",{player:row.nickname})} placeholder={t("Search name or FID")} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {row.remembered&&<small>{t("Previously confirmed OCR name")}</small>}
   <label className="ocr-card-field">{t("Player")}<select className={row.match==="suggested"?"ocr-match-warning":row.match==="unknown"?"ocr-match-unresolved":""} aria-label={t("Match {player}",{player:row.nickname})} value={row.fid} onChange={e=>{onChoose(e.target.value);setQuery("")}}><option value="">{t("Choose player")}</option>{filtered.map(p=><option key={p.fid} value={p.fid}>{p.nickname?.trim()||t("Nickname unconfirmed")} · {p.fid}</option>)}</select></label>
   {query.trim()&&!filtered.some(p=>p.fid!==row.fid)&&<small>{t("No other matching players.")}</small>}
 </div>;
}
