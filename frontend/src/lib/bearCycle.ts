import {reviewRowIssue,summarizeReview,type ReviewRow} from "./ocrReview";
import type {BearPlan,ManualEvent,ManualRow,ManualSession} from "./types";

export const bearPresent=(row:ManualRow)=>row.attendance==="confirmed_present"||(row.metrics.damage??0)>0;
export const trapLabel=(key:string)=>key.replace("trap_","Trap ");
export function parseExpectedTraps(value:string):string[]|null {
 const parts=value.split(",").map(s=>s.trim());
 if(!parts.length||parts.length>30||parts.some(s=>!/^([1-9]|[12][0-9]|30)$/.test(s))||new Set(parts).size!==parts.length)return null;
 return parts.map(n=>"trap_"+n).sort((a,b)=>Number(a.slice(5))-Number(b.slice(5)));
}
export function bearPlanIssues(plan:BearPlan,sessions:ManualSession[],expected:string[]|null):string[]{
 const issues:string[]=[];
 const actual=new Set(sessions.map(s=>s.session_key));
 if(!expected||!expected.length||plan.expected_keys.some(k=>!expected.includes(k)))issues.push("Include every expected trap, including both original traps unless explicitly cancelled.");
 if(expected?.some(k=>!actual.has(k)))issues.push("Record missing traps: "+expected.filter(k=>!actual.has(k)).map(trapLabel).join(", ")+".");
 if(expected&&[...actual].some(k=>!expected.includes(k)))issues.push("Include every recorded trap in the expected cycle.");
 if(plan.missing_forecasts.length)issues.push("Resolve missing forecasts in Calendar: "+plan.missing_forecasts.map(trapLabel).join(", ")+".");
 const unlinked=plan.slots.filter(s=>s.schedule_status==="scheduled"&&(!s.linked||s.confidence!=="confirmed"));
 if(unlinked.length)issues.push("Link and confirm scheduled traps in Calendar: "+unlinked.map(s=>trapLabel(s.key)).join(", ")+".");
 const cancelled=plan.slots.filter(s=>s.schedule_status==="cancelled"&&actual.has(s.key));
 if(cancelled.length)issues.push("Resolve recorded sessions for cancelled traps: "+cancelled.map(s=>trapLabel(s.key)).join(", ")+".");
 const empty=sessions.filter(s=>!s.rows.some(bearPresent));
 if(empty.length)issues.push("Record participants for "+empty.map(s=>trapLabel(s.session_key)).join(", ")+".");
 return issues;
}
export type BearAttribution="primary"|"outside"|"unresolved";
export type BearOcrScope={primaryId:string;homes:Readonly<Record<string,string|null>>;conflicts:ReadonlySet<string>};
export function bearAttribution(fid:string,{primaryId,homes,conflicts}:BearOcrScope):BearAttribution {
 if(conflicts.has(fid)||!homes[fid])return "unresolved";
 return homes[fid]===primaryId?"primary":"outside";
}

// The first number is evidence rows, not people. Only matched, nonconflicting
// FIDs may be counted as people; sightings in another host do not affect credit.
export function bearOcrReconciliation(rows:ReviewRow[],scope:BearOcrScope){
 const {conflicts}=summarizeReview(rows,"bear_trap");
 const people=new Set<string>();
 const counts={recognized:rows.length,primary:0,outside:0,unresolved:0,needsReview:0,omitted:0,duplicates:0};
 for(const row of rows){
  if(!row.include){counts.omitted++;continue}
  if(row.match==="suggested"||reviewRowIssue(row,"bear_trap")||conflicts.has(row.fid)){counts.needsReview++;continue}
  if(people.has(row.fid)){counts.duplicates++;continue}
  people.add(row.fid);
  counts[bearAttribution(row.fid,scope)]++;
 }
 return counts;
}

export function bearCycleSummary(event:ManualEvent,primary:string,homes:Record<string,string>,roster:string[],excused:string[],noDuty:string[]){
 const present=new Set(event.sessions.flatMap(s=>s.rows.filter(bearPresent).map(r=>r.fid)));
 const managed=[...present].filter(f=>homes[f]===primary);
 const excluded=[...present].filter(f=>!!homes[f]&&homes[f]!==primary);
 const unresolved=[...present].filter(f=>!homes[f]);
 const eligible=roster.filter(f=>homes[f]===primary);
 const exceptions=eligible.filter(f=>!present.has(f)&&excused.includes(f));
 const ineligible=eligible.filter(f=>!present.has(f)&&noDuty.includes(f));
 const absent=eligible.filter(f=>!present.has(f)&&!exceptions.includes(f)&&!ineligible.includes(f));
 const unknown=[...new Set([...unresolved,...roster.filter(f=>!homes[f])])];
 const conflicts=event.sessions.flatMap(s=>s.rows.filter(r=>bearPresent(r)&&(r.eligibility==="no_duty"||["excused","no_duty","confirmed_absent"].includes(r.attendance))).map(r=>r.fid));
 return {present,managed,excluded,unresolved,eligible,exceptions,ineligible,absent,unknown,conflicts:[...new Set(conflicts)]};
}
