import {useMemo,useState} from "react";
import type {Player} from "../lib/types";
import type {ReviewRow} from "../lib/ocrReview";
import {rankedPlayers,filterOcrPlayers} from "../lib/ocrMatching";

export function OcrPlayerPicker({row,players,onChoose}:{row:ReviewRow;players:Player[];onChoose:(fid:string)=>void}){
 const [query,setQuery]=useState("");
 const ordered=useMemo(()=>rankedPlayers(row.unreadableName?"":row.nickname,players),[row.nickname,row.unreadableName,players]);
 const filtered=filterOcrPlayers(query,ordered,row.fid);
 return <div className="ocr-player-picker">
   <label className="ocr-card-field">Find player by name or FID<input type="search" aria-label={"Search players for "+row.nickname} placeholder="Search name or FID" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {row.remembered&&<small>Previously confirmed OCR name</small>}
   <label className="ocr-card-field">Player<select className={row.match==="suggested"?"ocr-match-warning":row.match==="unknown"?"ocr-match-unresolved":""} aria-label={"Match "+row.nickname} value={row.fid} onChange={e=>{onChoose(e.target.value);setQuery("")}}><option value="">Choose player</option>{filtered.map(p=><option key={p.fid} value={p.fid}>{p.nickname??p.fid} · {p.fid}</option>)}</select></label>
   {query.trim()&&!filtered.some(p=>p.fid!==row.fid)&&<small>No other matching players.</small>}
 </div>;
}
