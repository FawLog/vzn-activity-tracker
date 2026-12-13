import {ApiRequestError} from "./api";
import {championshipRows} from "./championship";
import type {ManualSession,ManualSessionSave,ManualRow} from "./types";

export const AUTOSAVE_DELAY=1200;
const hasEvidence=(r:ManualRow)=>r.eligibility!=="unknown"||r.registration!=="unknown"||r.attendance!=="unknown"||!!r.role||!!r.registered_by||Object.keys(r.metrics).length>0;
export function canMarkFoundryAbsent(row:ManualRow):boolean{
 return row.registration==="registered"&&!!row.role&&row.eligibility!=="no_duty"&&row.attendance!=="excused"&&row.attendance!=="no_duty"&&!(row.metrics.personal_points>0);
}
export function normalizeFoundryAttendance(row:ManualRow):ManualRow{
 if(row.metrics.personal_points===0&&canMarkFoundryAbsent(row))return {...row,attendance:"confirmed_absent"};
 if(row.attendance==="confirmed_absent"&&!canMarkFoundryAbsent(row))return {...row,attendance:"unknown"};
 if(row.attendance==="confirmed_present"&&row.metrics.personal_points===0)return {...row,attendance:"unknown"};
 return row;
}
export function setFoundryPoints(row:ManualRow,points:number|undefined):ManualRow{
 const metrics={...row.metrics};
 if(points===undefined)delete metrics.personal_points;else metrics.personal_points=points;
 const attendance=points!==undefined&&points>0&&row.eligibility!=="no_duty"&&row.attendance!=="no_duty"&&row.attendance!=="excused"?"confirmed_present":
  points===undefined&&(row.attendance==="confirmed_present"||row.attendance==="confirmed_absent"&&row.metrics.personal_points===0)?"unknown":row.attendance;
 return normalizeFoundryAttendance({...row,metrics,attendance});
}
export function draftSavePayload(draft:ManualSession,previous:ManualSession|undefined,explicit:ReadonlySet<string>,kind:string):ManualSessionSave{
 const stored=new Set(previous?.rows.map(r=>r.fid)??[]);
 const rows=draft.rows.filter(r=>stored.has(r.fid)||explicit.has(r.fid)||hasEvidence(r));
 const normalized=rows.flatMap(r=>{
  if(kind==="alliance_championship")return championshipRows([r],!!draft.roster_complete&&!!draft.registration_complete&&r.eligibility==="confirmed");
  const registration=r.registration==="not_registered"&&(!draft.roster_complete||!draft.registration_complete)?"unknown":r.registration;
  if(kind==="foundry")return [normalizeFoundryAttendance({...r,registration})];
  const attendance=r.attendance==="confirmed_absent"&&(!draft.roster_complete||!draft.attendance_complete)?"unknown":r.attendance;
  return [{...r,registration,attendance}];
 });
 return {revision:draft.revision,roster_complete:!!draft.roster_complete,registration_complete:!!draft.registration_complete,attendance_complete:!!draft.attendance_complete,results_complete:!!draft.results_complete,rows:normalized,...(kind==="foundry"||kind==="canyon"?{foundry_details:draft.foundry_details??{}}:{})};
}
export function draftValidation(payload:ManualSessionSave,kind:string):string{
 const details=payload.foundry_details;
 if(details){
  for(const [key,max] of [["main_count",30],["substitute_count",10],["own_score",Number.MAX_SAFE_INTEGER],["opponent_score",Number.MAX_SAFE_INTEGER]] as const){
   const value=details[key];if(value!=null&&(!Number.isSafeInteger(value)||value<0||value>max))return "Correct "+key.replaceAll("_"," ")+".";
  }
  if(details.opponent_state&&!/^\d+$/.test(details.opponent_state))return "Opponent state must be numeric.";
  if(details.own_score!=null&&details.opponent_score!=null&&((details.outcome==="victory"&&details.own_score<=details.opponent_score)||(details.outcome==="defeat"&&details.own_score>=details.opponent_score)))return "Battle outcome conflicts with team scores.";
 }
 if(payload.rows.length>500||new Set(payload.rows.map(r=>r.fid)).size!==payload.rows.length)return "Review duplicate players or roster size.";
 for(const r of payload.rows){
  if(Object.entries(r.metrics).some(([k,v])=>!Number.isSafeInteger(v)||v<0||k==="rank"&&v<1))return r.nickname+": enter valid whole-number metrics.";
  if((r.metrics.missions_completed??0)>(r.metrics.missions_accepted??Number.MAX_SAFE_INTEGER))return r.nickname+": completed missions exceed accepted missions.";
  if((r.metrics.damage??0)>0||(r.metrics.personal_points??0)>0){
   if(r.attendance==="confirmed_absent"||((kind==="foundry"||kind==="canyon")&&(r.eligibility==="no_duty"||["excused","no_duty"].includes(r.attendance))))return r.nickname+": positive score conflicts with attendance.";
  }
 }
 return "";
}
export function saveFailureKind(error:unknown):"error"|"conflict"{
 if(error instanceof ApiRequestError&&(error.status===404||error.status===409&&/changed|reload|only active draft|not active|no longer|not found/i.test(error.message)))return "conflict";
 return "error";
}
