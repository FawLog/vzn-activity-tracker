import type {ManualSession} from "./types";

type RegistrationSession=Pick<ManualSession,"session_key"|"registration_complete"|"rows">;

// Raw draft evidence: a ranking row (including zero points) or explicit
// presence must have a reviewed registration in the very same legion.
export function legionRegistrationConflicts(sessions:Pick<ManualSession,"id"|"session_key"|"rows">[]){
 return sessions.flatMap(s=>s.rows.filter(r=>r.registration!=="registered"&&(r.metrics.personal_points!==undefined||r.attendance==="confirmed_present"))
  .map(r=>({sessionId:s.id,sessionKey:s.session_key,fid:r.fid,nickname:r.nickname,registration:r.registration})));
}

/** Draft preview only; final historical roster and publication remain officer-attested. */
export function foundryRegistrationPreview(sessions:RegistrationSession[], roster:string[], exceptions:string[]=[]){
 const keys=new Set(sessions.map(s=>s.session_key));
 const complete=sessions.length===2&&keys.has("legion_1")&&keys.has("legion_2")&&sessions.every(s=>s.registration_complete);
 const selected=new Set(sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered").map(r=>r.fid)));
 const excludedFids=new Set(exceptions);
 const registered:string[]=[],notRegistered:string[]=[],unknown:string[]=[],excluded:string[]=[];
 for(const fid of new Set(roster)){
  if(excludedFids.has(fid))excluded.push(fid);
  else if(selected.has(fid))registered.push(fid);
  else if(complete)notRegistered.push(fid);
  else unknown.push(fid);
 }
 return {complete,registered,notRegistered,unknown,excluded};
}

/** Match the reviewed unique selected players to both explicit game counts. */
export function registrationCountsMatch(rows:ManualSession["rows"], details:ManualSession["foundry_details"],deriveMissing=false):boolean {
 const selected=rows.filter(r=>r.registration==="registered");
 const main=details?.main_count??(deriveMissing&&selected.length?selected.filter(r=>r.role==="main").length:undefined),sub=details?.substitute_count??(deriveMissing&&selected.length?selected.filter(r=>r.role==="substitute").length:undefined);
 return typeof main==="number"&&Number.isInteger(main)&&main>=0&&main<=30&&typeof sub==="number"&&Number.isInteger(sub)&&sub>=0&&sub<=10&&new Set(selected.map(r=>r.fid)).size===selected.length&&selected.every(r=>r.role==="main"||r.role==="substitute")&&selected.filter(r=>r.role==="main").length===main&&selected.filter(r=>r.role==="substitute").length===sub;
}

/** Readiness is not attestation: the officer explicitly confirms both full rankings on publish. */
export function legionEvidenceStatus(session?: Pick<ManualSession,"rows"|"foundry_details"|"registration_complete"|"results_complete">){
 if(!session)return {registration:"Not recorded",ranking:"Not recorded",present:0,registered:0,stage:"registration" as const,ready:false};
 const registered=session.rows.filter(r=>r.registration==="registered").length;
 const present=session.rows.filter(r=>(r.metrics.personal_points??0)>0).length;
 const scores=session.rows.filter(r=>r.metrics.personal_points!==undefined);
 const countsMatch=registrationCountsMatch(session.rows,session.foundry_details);
 const conflicts=scores.filter(r=>r.registration!=="registered").length;
 const missingPoints=session.rows.filter(r=>r.metrics.rank!==undefined&&r.metrics.personal_points===undefined).length;
 const registration=countsMatch?(session.registration_complete?"Verified":registered+" selected · ready to verify"):"Check registration counts / roles";
 const ranking=conflicts?conflicts+" results without registration":missingPoints?missingPoints+" ranking rows missing points":scores.length?(session.results_complete?"Verified · ":"Recorded · ")+scores.length+" scores":session.results_complete?"Empty ranking verified":"Import personal ranking";
 return {registration,ranking,present,registered,stage:!countsMatch||conflicts?"registration" as const:"results" as const,ready:session.rows.length>0&&countsMatch&&!conflicts&&!missingPoints&&(scores.length>0||session.results_complete)};
}


export function legionReview(session?:ManualSession,emptyAttested=false,deriveMissing=false){
 const base=legionEvidenceStatus(session);
 const rows=session?.rows??[];
 const registered=rows.filter(r=>r.registration==="registered");
 const main=registered.filter(r=>r.role==="main").length;
 const sub=registered.filter(r=>r.role==="substitute").length;
 const scores=rows.filter(r=>r.metrics.personal_points!==undefined);
 const rankOnly=rows.filter(r=>r.metrics.rank!==undefined&&r.metrics.personal_points===undefined).length;
 const ranks=rows.flatMap(r=>r.metrics.rank===undefined?[]:[r.metrics.rank]);
 const badRanks=ranks.some(r=>!Number.isInteger(r)||r<1||r>40)||new Set(ranks).size!==ranks.length;
 const size=session?.foundry_details?.foundry_report?.ranking_size;
 const rankedScores=new Set(scores.flatMap(r=>r.metrics.rank===undefined?[]:[r.metrics.rank]));
 const missingRankCoverage=!!size&&(rankedScores.size!==size||Array.from({length:size},(_,i)=>i+1).some(r=>!rankedScores.has(r)));
 const conflicts=scores.filter(r=>r.registration!=="registered").length;
 const contradictory=rows.filter(r=>r.attendance==="confirmed_present"&&!(r.metrics.personal_points>0)).length;
 const countsMatch=!!session&&registrationCountsMatch(rows,session.foundry_details,deriveMissing);
 const canAttestEmpty=!!session&&!size&&!scores.length&&!rankOnly&&!contradictory;
 const emptyConfirmed=canAttestEmpty&&(emptyAttested||!!session?.results_complete);
 const registration= session? main+"/"+(session.foundry_details?.main_count??(deriveMissing&&registered.length?main:"—"))+" main · "+sub+"/"+(session.foundry_details?.substitute_count??(deriveMissing&&registered.length?sub:"—"))+" substitutes":"Not recorded";
 const ranking=!session?"Not recorded":!rows.length?"Save player records":conflicts?conflicts+" results without registration":rankOnly?rankOnly+" ranking rows missing points":badRanks?"Resolve invalid or duplicate ranking positions":missingRankCoverage?"Complete all "+size+" positions in the reviewed ranking":contradictory?contradictory+" present without positive points":scores.length?scores.length+" scores · "+base.present+" positive":emptyConfirmed?"Empty ranking confirmed":"Import personal ranking";
 return {registration,ranking,registrationReady:countsMatch,rankingReady:!!session&&rows.length>0&&!conflicts&&!rankOnly&&!badRanks&&!missingRankCoverage&&!contradictory&&(scores.length>0||emptyConfirmed),canAttestEmpty,emptyConfirmed,scoreCount:scores.length,main,sub,present:base.present,registered:registered.length};
}

export function legionCyclePreview(sessions:ManualSession[],roster:string[],excused:string[],noDuty:string[],allianceId:string,historical:Record<string,string>,complete=false,conflictingFids:string[]=[]){
 const conflicts=new Set(conflictingFids);
 const allowed=(fid:string)=>!conflicts.has(fid)&&(!historical[fid]||historical[fid]===allianceId);
 const exceptions=new Set([...excused,...noDuty]);
 const registered=new Set(sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered"&&allowed(r.fid)).map(r=>r.fid)));
 const present=new Set(sessions.flatMap(s=>s.rows.filter(r=>r.metrics.personal_points>0&&allowed(r.fid)).map(r=>r.fid)));
 const eligible=[...new Set(roster)].filter(f=>allowed(f)&&!exceptions.has(f));
 const noShows=complete?sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered"&&eligible.includes(r.fid)&&r.eligibility!=="no_duty"&&!["excused","no_duty"].includes(r.attendance)&&!(r.metrics.personal_points>0)).map(r=>({fid:r.fid,session_key:s.session_key}))):[];
 const notRegistered=complete?eligible.filter(f=>!registered.has(f)&&!present.has(f)):[];
 const unknown=complete?[]:eligible.filter(f=>!registered.has(f)&&!present.has(f));
 return {registered:[...registered].filter(f=>!exceptions.has(f)),present:[...present],noShows,notRegistered,unknown};
}
