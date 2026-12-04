import {t} from "../lib/i18n";
import {displayAvatarFeedback} from "../lib/i18n/errors";
import {useEffect,useRef,useState} from "react";
import type {AvatarRegion} from "../lib/ocrParser";
import type {Player} from "../lib/types";
import {avatarCandidate,cropSignature,rosterAvatarSignatures,type AvatarSignature} from "../lib/avatarSimilarity";
import {PlayerAvatar} from "./PlayerAvatar";

export function AvatarMatchHint({region,image,players,onChoose}:{region:AvatarRegion;image:Blob;players:Player[];onChoose:(fid:string)=>void}){
 const [state,setState]=useState<"idle"|"running"|"done">("idle");
 const [hint,setHint]=useState<string>();
 const [note,setNote]=useState("");
 const [cropReady,setCropReady]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 const search=async()=>{
  if(state==="running")return;
  setState("running");setHint(undefined);setNote("");setCropReady(false);
  try{
   const bitmap=await createImageBitmap(image);
   let query:AvatarSignature;
   try{
    if(!active.current)return;
    const {x,y,size}=region;
    if(x<0||y<0||size<20||x+size>bitmap.width||y+size>bitmap.height)throw new Error("Avatar crop is incomplete.");
    query=cropSignature(bitmap,x,y,size);
    const target=canvas.current,ctx=target?.getContext("2d");
    if(target&&ctx){target.width=64;target.height=64;ctx.drawImage(bitmap,x,y,size,size,0,0,64,64);setCropReady(true)}
   }finally{bitmap.close()}
   const available=players.filter(p=>!!p.avatar_url);
   const candidates:{fid:string;signatures:AvatarSignature[]}[]=[];
   // Limit external image fetches; only on this explicit operator action.
   // Duplicate image URLs are fetched once but retain all candidate FIDs.
   const urls=[...new Set(available.map(p=>p.avatar_url!))].slice(0,160);
   const byUrl=new Map<string,AvatarSignature[]>();
   for(let i=0;i<urls.length&&active.current;i+=16){
    await Promise.all(urls.slice(i,i+16).map(async url=>{byUrl.set(url,await rosterAvatarSignatures(url))}));
   }
   if(!active.current)return;
   for(const p of available){const signatures=byUrl.get(p.avatar_url!);if(signatures?.length)candidates.push({fid:p.fid,signatures})}
   const fid=avatarCandidate(query,candidates);
   setHint(fid);
   setNote(fid?"Possible image match. Compare both avatars and confirm the player manually.":candidates.length?"No sufficiently distinct image match. Choose the player manually.":"Profile images cannot be compared in this browser (unavailable or cross-origin restricted). Choose manually.");
   if(candidates.length<players.length)setNote(prev=>prev+" Compared "+candidates.length+" of "+players.length+" roster profiles.");
  }catch(e){if(active.current)setNote(e instanceof Error?e.message:"Avatar comparison unavailable.")}
  finally{if(active.current)setState("done")}
 };
 const candidate=players.find(p=>p.fid===hint);
 return <div className="ocr-avatar-hint">
  <button type="button" className="button button--quiet" disabled={state==="running"} onClick={()=>void search()}>{t(state==="running"?"Comparing avatar images…":"Find avatar suggestion")}</button>
  <canvas ref={canvas} hidden={!cropReady} role="img" aria-label={t("Screenshot avatar crop")}/>
  {note&&<small role="status">{displayAvatarFeedback(note)}</small>}
  {candidate&&<div className="ocr-avatar-candidate"><PlayerAvatar url={candidate.avatar_url}/><span>{candidate.nickname?.trim()||candidate.fid}</span><button type="button" className="button button--secondary" onClick={()=>onChoose(candidate.fid)}>{t("Use suggested player")}</button></div>}
 </div>;
}
