import type {ManualEvent,ManualSession} from "./types";

const PREFIX="vzn-editor-recovery:v1:";
export const RECOVERY_TTL=24*60*60*1000;
const MAX_CHARS=512*1024;
export type RecoveryScope={groupId:string;eventId:string;eventType:string;allianceId:string;occurredOn:string};
export type DraftRecovery={version:1;scope:RecoveryScope;savedAt:number;session:ManualSession;dirty:boolean;explicit:string[];paste:string;pasteKind:string;stage:"registration"|"results"};
const key=(scope:RecoveryScope)=>PREFIX+JSON.stringify([scope.groupId,scope.eventId]);
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const strings=(x:unknown,max:number):x is string[]=>Array.isArray(x)&&x.length<=max&&x.every(v=>typeof v==="string"&&v.length<=256);
const sameScope=(a:RecoveryScope,b:RecoveryScope)=>a.groupId===b.groupId&&a.eventId===b.eventId&&a.eventType===b.eventType&&a.allianceId===b.allianceId&&a.occurredOn===b.occurredOn;
const isRow=(r:unknown)=>obj(r)&&typeof r.fid==="string"&&typeof r.nickname==="string"&&obj(r.metrics)&&Object.values(r.metrics).every(v=>typeof v==="number"&&Number.isFinite(v))&&["confirmed","unknown","no_duty"].includes(String(r.eligibility))&&["registered","not_registered","excused","unknown"].includes(String(r.registration))&&["confirmed_present","confirmed_absent","excused","no_duty","unknown"].includes(String(r.attendance))&&(r.role===null||r.role==="main"||r.role==="substitute")&&(r.registered_by===null||["player","officer","unknown"].includes(String(r.registered_by)));
function valid(v:unknown,scope:RecoveryScope,now:number):v is DraftRecovery{
 if(!obj(v)||v.version!==1||!obj(v.scope)||v.scope.groupId!==scope.groupId||v.scope.eventId!==scope.eventId||typeof v.scope.eventType!=="string"||typeof v.scope.allianceId!=="string"||typeof v.scope.occurredOn!=="string"||typeof v.savedAt!=="number"||!Number.isFinite(v.savedAt)||v.savedAt>now||now-v.savedAt>RECOVERY_TTL||typeof v.dirty!=="boolean"||typeof v.paste!=="string"||v.paste.length>MAX_CHARS||!strings(v.explicit,500)||!["registration","metrics","main","substitute"].includes(String(v.pasteKind))||!["registration","results"].includes(String(v.stage)))return false;
 const s=v.session;
 return obj(s)&&typeof s.id==="string"&&typeof s.session_key==="string"&&typeof s.started_at==="string"&&Number.isSafeInteger(s.revision)&&Number(s.revision)>=0&&(s.host_alliance_id===undefined||s.host_alliance_id===null||typeof s.host_alliance_id==="string")&&["roster_complete","registration_complete","attendance_complete","results_complete"].every(k=>typeof s[k]==="boolean")&&(s.foundry_details===undefined||obj(s.foundry_details))&&Array.isArray(s.rows)&&s.rows.length<=500&&s.rows.every(isRow)&&new Set(s.rows.map(r=>r.fid)).size===s.rows.length&&(v.dirty||!!v.paste.trim());
}
export function readRecovery(scope:RecoveryScope,now=Date.now(),storage?:Storage):DraftRecovery|null{
 try{
  storage=storage??sessionStorage;
  const raw=storage.getItem(key(scope));if(!raw)return null;
  if(raw.length>MAX_CHARS){storage.removeItem(key(scope));return null}
  const parsed:unknown=JSON.parse(raw);
  if(!valid(parsed,scope,now)){storage.removeItem(key(scope));return null}
  return parsed;
 }catch{return null}
}
export function writeRecovery(value:DraftRecovery,storage?:Storage):boolean{
 try{
  storage=storage??sessionStorage;
  const raw=JSON.stringify(value);
  if(raw.length>MAX_CHARS||!valid(JSON.parse(raw),value.scope,value.savedAt))return false;
  storage.setItem(key(value.scope),raw);return true;
 }catch{return false}
}
export function removeRecovery(scope:RecoveryScope,storage?:Storage):boolean{
 try{(storage??sessionStorage).removeItem(key(scope));return true}catch{return false}
}
export function clearEditorRecovery(){
 try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k&&(k.startsWith(PREFIX)||k.startsWith("vzn-review-recovery:v1:")))sessionStorage.removeItem(k)}}catch{/* unavailable storage */}
}
export function recoveryMatches(value:DraftRecovery,scope:RecoveryScope,event:ManualEvent):boolean{
 if(!sameScope(value.scope,scope)||event.status!=="draft"||event.event_id!==scope.eventId||event.event_type!==scope.eventType)return false;
 const s=event.sessions.find(s=>s.id===value.session.id);
 return !!s&&s.revision===value.session.revision&&s.session_key===value.session.session_key&&s.started_at===value.session.started_at&&(s.host_alliance_id??null)===(value.session.host_alliance_id??null);
}
export function downloadRecovery(value:DraftRecovery){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="vzn-local-draft.json";document.body.appendChild(a);a.click();a.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
