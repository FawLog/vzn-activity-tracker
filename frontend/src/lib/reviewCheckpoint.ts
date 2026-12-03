import {useLayoutEffect,useState} from "react";
import type {ManualEvent} from "./types";
import {RECOVERY_TTL} from "./draftRecovery";

const PREFIX="vzn-review-recovery:v1:";
const LIMIT=256*1024;
type Mode="auto"|"partial"|"complete";
type Roster={roster:string[];excused:string[];noDuty:string[];mode:Mode};
export type LegionReviewDraft=Roster&{emptyRankings:Record<string,number>};
export type BearReviewDraft=Roster&{reviewed:Record<string,string>;adjustExpected:boolean;expectedInput:string};
export type SingleReviewDraft={mode:Mode;expectedRegistered:string;rosterOverrides:Record<string,boolean>};
type Kinds={legions:LegionReviewDraft;bear:BearReviewDraft;single:SingleReviewDraft};
type Kind=keyof Kinds;
export type ReviewCheckpoint<T>={version:1;savedAt:number;signature:string;value:T};
const key=(scope:string,kind:Kind)=>PREFIX+JSON.stringify([scope,kind]);
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const ids=(x:unknown)=>Array.isArray(x)&&x.length<=500&&x.every(s=>typeof s==="string"&&s.length>0&&s.length<=256)&&new Set(x).size===x.length;
const dict=(x:unknown,predicate:(x:unknown)=>boolean,max=500)=>object(x)&&Object.entries(x).length<=max&&Object.entries(x).every(([k,v])=>k.length>0&&k.length<=256&&predicate(v));
function valid<K extends Kind>(kind:K,x:unknown):x is Kinds[K]{
 if(!object(x)||!["auto","partial","complete"].includes(String(x.mode)))return false;
 if(kind==="single")return typeof x.expectedRegistered==="string"&&x.expectedRegistered.length<=64&&dict(x.rosterOverrides,v=>typeof v==="boolean");
 if(!ids(x.roster)||!ids(x.excused)||!ids(x.noDuty))return false;
 if(kind==="legions")return dict(x.emptyRankings,v=>Number.isSafeInteger(v)&&Number(v)>=0,2);
 return dict(x.reviewed,v=>typeof v==="string"&&v.length>0&&v.length<=256)&&typeof x.adjustExpected==="boolean"&&typeof x.expectedInput==="string"&&x.expectedInput.length<=256;
}
export function readReviewCheckpoint<K extends Kind>(scope:string,kind:K,now=Date.now(),storage?:Storage):ReviewCheckpoint<Kinds[K]>|null{
 try{
  storage=storage??sessionStorage;
  const raw=storage.getItem(key(scope,kind));if(!raw)return null;
  const x:unknown=raw.length<=LIMIT?JSON.parse(raw):null;
  if(!object(x)||x.version!==1||typeof x.savedAt!=="number"||!Number.isFinite(x.savedAt)||x.savedAt>now||now-x.savedAt>RECOVERY_TTL||typeof x.signature!=="string"||!valid(kind,x.value)){storage.removeItem(key(scope,kind));return null}
  return {version:1,savedAt:x.savedAt,signature:x.signature,value:x.value};
 }catch{return null}
}
export function writeReviewCheckpoint<K extends Kind>(scope:string,kind:K,checkpoint:ReviewCheckpoint<Kinds[K]>,storage?:Storage):boolean{
 try{
  const raw=JSON.stringify(checkpoint);
  if(raw.length>LIMIT||!valid(kind,checkpoint.value))return false;
  (storage??sessionStorage).setItem(key(scope,kind),raw);return true;
 }catch{return false}
}
export function clearReviewCheckpoint(scope:string,kind:Kind,storage?:Storage):boolean{
 try{(storage??sessionStorage).removeItem(key(scope,kind));return true}catch{return false}
}
const sorted=(x:Record<string,unknown>)=>Object.entries(x).sort(([a],[b])=>a.localeCompare(b));
export function reviewEvidenceSignature(event:ManualEvent|null):string{
 if(!event)return "";
 return JSON.stringify([event.event_id,event.event_type,event.status,event.sessions.map(s=>[s.id,s.revision,s.session_key,s.started_at,s.host_alliance_id??null]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),sorted(event.historical_homes??{}),[...(event.historical_conflicts??[])].sort(),sorted(event.bear_plan?.revisions??{}),[...(event.bear_plan?.expected_keys??[])].sort(),event.previous_publication??null]);
}
export const reviewStorageScope=(scope:string,allianceId:string,date:string)=>JSON.stringify([scope,allianceId,date]);
export function useReviewCheckpoint<K extends Kind>(scope:string,kind:K,event:ManualEvent|null,value:Kinds[K],dirty:boolean,enabled=true){
 const signature=reviewEvidenceSignature(event);
 const [pending,setPending]=useState(()=>enabled?readReviewCheckpoint(scope,kind):null);
 const [warning,setWarning]=useState(false);
 const serialized=JSON.stringify(value);
 useLayoutEffect(()=>{
  if(!enabled||!event||event.status!=="draft"||pending)return;
  if(dirty)setWarning(!writeReviewCheckpoint(scope,kind,{version:1,savedAt:Date.now(),signature,value}));
  else{clearReviewCheckpoint(scope,kind);setWarning(false)}
 },[scope,kind,signature,serialized,dirty,enabled,pending]);
 return {pending,warning,stale:!!pending&&pending.signature!==signature,
  restore:()=>{const v=pending;setPending(null);return v?.value},
  discard:()=>{if(clearReviewCheckpoint(scope,kind)){setPending(null);setWarning(false);return true}setWarning(true);return false}
 };
}
