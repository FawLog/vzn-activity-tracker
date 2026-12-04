import {normalizeName,type ParsedRow} from "./ocrParser";
export type ReviewRow=ParsedRow & {previewItemId?:number;remembered?:boolean;fid:string;include:boolean;match:"exact"|"suggested"|"unknown"|"manual"};
// Two nameless cards on the same page must not be collapsed into one
// before an officer identifies them. Confirmed registrations still dedup by FID.
export function previewRowKey(row:ParsedRow, sourceInstance?:number):string{
 if(row.bearDamageAnchor!==undefined)return JSON.stringify(["bear-damage-row",sourceInstance??row.source,row.bearDamageAnchor]);
 if(row.registrationAnchor!==undefined)return JSON.stringify(["registration-card",sourceInstance??row.source,row.registrationAnchor]);
 return normalizeName(row.nickname)+":"+JSON.stringify([row.damage,row.completed,row.total,row.points,row.role,row.rank]);
}
export function summarizeReview(rows:ReviewRow[],eventType:string){
 const byFid=new Map<string,ReviewRow>();
 const conflicts=new Set<string>();
 let duplicates=0;
 const signature=(r:ReviewRow)=>eventType==="alliance_championship"?"registered":eventType==="bear_trap"?JSON.stringify([r.damage]):(eventType==="foundry_registration"||eventType==="canyon_registration")?JSON.stringify([r.role]):(eventType==="foundry_results"||eventType==="canyon_results")?JSON.stringify([r.points]):JSON.stringify([r.completed,r.total,r.points]);
 for(const row of rows){
   if(!row.include||!row.fid)continue;
   const first=byFid.get(row.fid);
   if(!first){byFid.set(row.fid,{...row});continue}
   if(signature(first)!==signature(row)||((eventType==="foundry_results"||eventType==="canyon_results")&&first.rank!==undefined&&row.rank!==undefined&&first.rank!==row.rank)){conflicts.add(row.fid);continue}
   duplicates++;
   byFid.set(row.fid,{...first,...((eventType==="foundry_results"||eventType==="canyon_results")&&first.rank===undefined&&row.rank!==undefined?{rank:row.rank}:{}),source:[...new Set([first.source,row.source])].join("; ")});
 }
 if(eventType==="canyon_results"||eventType==="foundry_results"){const rankOwners=new Map<number,string>();for(const row of byFid.values()){if(row.rank===undefined)continue;const prior=rankOwners.get(row.rank);if(prior&&prior!==row.fid){conflicts.add(prior);conflicts.add(row.fid)}else rankOwners.set(row.rank,row.fid)}}
 return {rows:[...byFid.values()],conflicts,duplicates};
}

/** Reconcile visible rank anchors without discarding unreadable evidence. */
export function canyonReviewRows(rows:ParsedRow[],end?:number):ParsedRow[]{
 const result=rows.map(r=>({...r}));
 // A clipped/unreadable row can be resolved only by compatible overlapping
 // evidence at the same rank. Contradictions remain separate for review.
 for(let i=result.length-1;i>=0;i--){
  const row=result[i];if(row.rank===undefined||(!row.unreadableName&&row.points!==undefined))continue;
  const compatible=result.filter((r,j)=>j!==i&&r.rank===row.rank&&!r.unreadableName&&(r.points!==undefined||row.points!==undefined)&&(row.points===undefined||r.points===undefined||r.points===row.points)&&(row.unreadableName||normalizeName(row.nickname)===normalizeName(r.nickname)));
  const identities=new Set(compatible.map(r=>normalizeName(r.nickname)+":"+(r.points??row.points)));
  if(compatible.length&&identities.size===1){const chosen=compatible[0];chosen.points=chosen.points??row.points;chosen.avatarRegion=chosen.avatarRegion??row.avatarRegion;chosen.scoreRegion=chosen.scoreRegion??row.scoreRegion;chosen.source=[...new Set([chosen.source,row.source])].join("; ");result.splice(i,1)}
 }
 const ranks=result.flatMap(r=>r.rank===undefined?[]:[r.rank]);
 if(ranks.length){
  for(let rank=end?1:Math.min(...ranks);rank<=Math.max(...ranks,end??0);rank++){
   if(!ranks.includes(rank))result.push({nickname:"Unreadable nickname · rank "+rank,unreadableName:true,rank,source:"Gap between recognized ranks"});
  }
 }
 return result;
}


// Exact identity is not enough: missing metrics and roles still need review.
export function reviewRowIssue(row:ReviewRow,eventType:string):string|null {
 if(!row.include)return null;
 if(!row.fid||row.match==="unknown")return "Choose player";
 if(eventType==="bear_trap"&&(!Number.isSafeInteger(row.damage)||(row.damage??0)<=0))return "Enter damage";
 if((eventType==="foundry_registration"||eventType==="canyon_registration")&&!row.role)return "Choose role";
 if((eventType==="foundry_results"||eventType==="canyon_results")&&(!Number.isSafeInteger(row.points)||(row.points??-1)<0||(row.rank!==undefined&&(!Number.isInteger(row.rank)||row.rank<1||row.rank>40))))return "Check personal points and rank";
 if(eventType==="alliance_mobilization"&&(!Number.isSafeInteger(row.completed)||!Number.isSafeInteger(row.total)||!Number.isSafeInteger(row.points)||(row.completed??-1)<0||(row.total??-1)<0||(row.points??-1)<0||(row.completed??0)>(row.total??-1)))return "Check missions and points";
 return null;
}

export function reviewImportState(rows:ReviewRow[],eventType:string,hasCanyonReport=false){
 const summary=summarizeReview(rows,eventType);
 const selected=rows.filter(r=>r.include);
 const issues=selected.filter(r=>reviewRowIssue(r,eventType)!==null);
 const suggested=selected.filter(r=>r.match==="suggested");
 // The final Review & import action attests the visible suggestions, not
 // the OCR algorithm. Never promote unknown identities or excluded rows.
 const ready=(summary.rows.length>0||((eventType==="canyon_results"||eventType==="foundry_results")&&hasCanyonReport))&&!summary.conflicts.size&&!issues.length;
 const confirmedRows=ready?summarizeReview(rows.map(r=>r.include&&r.match==="suggested"?{...r,match:"manual" as const}:r),eventType).rows:[];
 return {summary,issues,suggested,ready,confirmedRows};
}
