import type { ParsedRow } from "./ocrParser";
export type ReviewRow=ParsedRow & {fid:string;include:boolean;match:"exact"|"suggested"|"unknown"|"manual"};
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
 if(eventType==="canyon_results"){const rankOwners=new Map<number,string>();for(const row of byFid.values()){if(row.rank===undefined)continue;const prior=rankOwners.get(row.rank);if(prior&&prior!==row.fid){conflicts.add(prior);conflicts.add(row.fid)}else rankOwners.set(row.rank,row.fid)}}
 return {rows:[...byFid.values()],conflicts,duplicates};
}

/** Reconcile visible rank anchors without discarding unreadable evidence. */
export function canyonReviewRows(rows:ParsedRow[]):ParsedRow[]{
 const known=rows.filter(r=>r.rank!==undefined);
 const result=rows.filter(r=>!r.unreadableName||!known.some(k=>!k.unreadableName&&k.rank===r.rank&&k.points===r.points));
 const ranks=known.map(r=>r.rank!);
 if(ranks.length){
  for(let rank=Math.min(...ranks);rank<=Math.max(...ranks);rank++){
   if(!ranks.includes(rank))result.push({nickname:"Unreadable nickname · rank "+rank,unreadableName:true,rank,source:"Gap between recognized ranks"});
  }
 }
 return result;
}
