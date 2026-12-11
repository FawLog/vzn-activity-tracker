import type {ActivityCell,ActivityPlayer,AnalyticsReport,PersonalActivityCell} from "./analytics";
import {participationKinds} from "./analytics";
import type {CalendarOccurrence} from "./calendar";
import {addDays,utcDay,weekStart} from "./calendar";

export type ReviewEvent=AnalyticsReport["events"][number];
export type ReviewState=ActivityCell|"outside"|"unresolved"|"unobserved";
export const positive=(cell:ActivityCell)=>cell==="positive"||cell==="present_no_show";
export const negative=(cell:ActivityCell)=>cell==="negative"||cell==="not_registered"||cell==="no_show";
export const reviewEvents=(report:AnalyticsReport)=>report.events.filter(e=>participationKinds.some(k=>k===e.event_type)).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on)||a.id.localeCompare(b.id));
export function personalCell(event:ReviewEvent,fid:string):PersonalActivityCell{
 return event.personal_activity?.[fid]??{home:"unresolved",outcome:event.activity_cells[fid]??"unknown",recorded:event.activity_cells[fid]!==undefined,registration:null,partial_battle:false};
}
export function reviewState(cell:PersonalActivityCell):ReviewState{
 return cell.home==="outside"?"outside":cell.home==="unresolved"?"unresolved":!cell.recorded?"unobserved":cell.outcome;
}
export function matrixReviewState(cell:PersonalActivityCell,kind:string):ReviewState{
 const state=reviewState(cell);
 if(kind!=="alliance_championship"||state==="outside")return state;
 // The championship column is about registration, not battle attendance or historical home.
 if(cell.registration&&cell.registration!=="unknown")return cell.registration;
 return state==="unresolved"||state==="unobserved"||state==="mixed"?state:"unknown";
}
export function reviewFacts(events:ReviewEvent[],player:ActivityPlayer){
 let partial=false,absenceWithoutNoShow=0,reviewIssues=0,attended=0,registered=0,missed=0,confirmedAbsences=0,notSelected=0,noShows=0,unknown=0,outside=0,excused=0,known=0,positives=0,expected=0;
 let lastParticipation:string|null=null,lastRegistration:string|null=null;
 const dates=new Map<string,ReviewState[]>();
 for(const event of [...events].sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on)||a.id.localeCompare(b.id))){
  const cell=personalCell(event,player.fid),state=reviewState(cell),champ=event.event_type==="alliance_championship";
  // Saved positive evidence remains visible even when the historical home is unresolved.
  if(cell.home!=="outside"&&positive(cell.outcome)&&!champ){attended++;lastParticipation=event.occurred_on}
  if(cell.home!=="outside"&&(cell.registration==="positive"||champ&&positive(cell.outcome))){registered++;lastRegistration=event.occurred_on}
  if(cell.home==="outside"){outside++;continue}
  if(cell.home==="primary"){expected++;if(cell.partial_battle)partial=true}
  if(state==="excused"){excused++;continue}
  if(state==="unresolved"||state==="unknown"||state==="unobserved"||state==="mixed"){
   unknown++;
   // Review only a known opportunity with missing evidence, or an actual
   // published player record that still needs context. A small sample alone
   // is not a problem, nor is an unresolved home with no player record.
   if(event.session_count>0&&(cell.home==="primary"||cell.recorded))reviewIssues++;
  }
  else if(positive(cell.outcome)){known++;positives++}
  else if(negative(cell.outcome)){known++;if(!champ){missed++;if(state!=="not_registered")confirmedAbsences++}}
  if(!champ&&state==="negative")absenceWithoutNoShow++;
  if(state==="not_registered")notSelected++;
  if(state==="no_show"||state==="present_no_show")noShows++;
  if(!champ){const old=dates.get(event.occurred_on)??[];old.push(state);dates.set(event.occurred_on,old)}
 }
 // UTC day precision: a day with any presence or uncertain outcome breaks a
 // streak. Outside and excused days are not opportunities. Do not invent order
 // among events on the same UTC date.
 let streak=0;
 for(const [,states] of [...dates].sort(([a],[b])=>a.localeCompare(b))){
  if(states.every(s=>s==="negative"||s==="no_show"||s==="not_registered"))streak++;
  else streak=0;
 }
 return {absenceWithoutNoShow,reviewIssues,attended,registered,missed,confirmedAbsences,notSelected,noShows,unknown,outside,excused,known,positives,expected,streak,lastParticipation,lastRegistration,
  rate:known?100*positives/known:null,comparable:!partial&&known>=3&&unknown===0&&expected===known+excused};
}
export type ReviewFacts=ReturnType<typeof reviewFacts>;
export function compareActualAttendance(a:Pick<ReviewFacts,"attended"|"missed">,b:Pick<ReviewFacts,"attended"|"missed">,descending:boolean){
 // No evidence is not a recorded zero. Keep unassessed players last in both directions.
 const hasEvidence=(f:typeof a)=>Number(f.attended>0||f.missed>0);
 return hasEvidence(b)-hasEvidence(a)||(descending?b.attended-a.attended:a.attended-b.attended);
}
export function trend(current:ReviewFacts,previous:ReviewFacts|undefined){return current.comparable&&previous?.comparable&&current.rate!==null&&previous.rate!==null?current.rate-previous.rate:null}
export type ReviewFilter="absences"|"issues"|"all"|"noParticipation"|"missed"|"noShows"|"unknown"|"new"|"decline";
export function matchesReview(filter:ReviewFilter,facts:ReviewFacts,p:ActivityPlayer,start:string,end:string,delta:number|null){
 switch(filter){
 case "absences":return facts.absenceWithoutNoShow>0;
 case "issues":return facts.reviewIssues>0;
 case "noParticipation":return facts.attended===0;
 case "missed":return facts.missed>0;
 case "noShows":return facts.noShows>0;
 case "unknown":return !facts.comparable;
 case "new":return !!p.current_home_since&&p.current_home_since>=start&&p.current_home_since<=end;
 case "decline":return delta!==null&&delta<0;
 default:return true;
 }
}
export function previousPeriod(start:string,end:string){const days=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;return {start:addDays(start,-days),end:addDays(start,-1)}}
export function calendarRanges(start:string,end:string){const ranges:{start:string;end:string}[]=[];const exclusive=addDays(end,1);for(let from=start;from<exclusive;){const next=addDays(from,93);const to=next<exclusive?next:exclusive;ranges.push({start:from,end:to});from=to}return ranges}
export function elapsedSlots(rows:CalendarOccurrence[],start:string,end:string,now=new Date()){
 const today=utcDay(now),time=now.getTime();
 const completed=rows.filter(r=>r.scope==="alliance"&&participationKinds.some(k=>k===r.event_type)&&r.schedule_status!=="cancelled"&&r.confidence==="confirmed"&&r.starts_at.slice(0,10)>=start&&r.starts_at.slice(0,10)<=end
 &&(r.event_type!=="foundry"&&r.event_type!=="canyon"||!!r.entry_session_key?.startsWith("legion_")||r.review?.scope==="session"||(!r.cycle_id&&(!r.phase||/^(battle|legion[ _][12])$/i.test(r.phase))))
 &&(r.ends_at?(r.precision==="date"?r.ends_at<=today:Date.parse(r.ends_at)<=time):r.starts_at.slice(0,10)<today));
 return [...new Map(completed.map(r=>[r.id,r])).values()].sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
}

export type SlotStatus="published"|"draft"|"unlinked";
export function slotStatus(row:CalendarOccurrence):SlotStatus{
 const r=row.review;
 if(!r)return "unlinked";
 if(r.publication==="draft")return "draft";
 // Publication is a recording status, not a checklist of internal flags.
 return "published";
}
export function calendarEvidence(rows:CalendarOccurrence[],start:string,end:string,now=new Date()){
 const slots=elapsedSlots(rows,start,end,now);
 return {total:slots.length,published:slots.filter(r=>r.review?.publication==="published").length,drafts:slots.filter(r=>slotStatus(r)==="draft").length,unlinked:slots.filter(r=>slotStatus(r)==="unlinked").length};
}
export type ReviewCriteria={maxRate:string;minAbsences:string;enough:boolean};
export const defaultCriteria:ReviewCriteria={maxRate:"",minAbsences:"",enough:false};
export function matchesCriteria(facts:ReviewFacts,criteria:ReviewCriteria){
 const rate=criteria.maxRate===""?null:Number(criteria.maxRate),misses=criteria.minAbsences===""?null:Number(criteria.minAbsences);
 if(rate!==null&&(!Number.isFinite(rate)||rate<0||rate>100||facts.rate===null||facts.rate>=rate))return false;
 if(misses!==null&&(!Number.isInteger(misses)||misses<0||facts.confirmedAbsences<misses))return false;
 return !criteria.enough||facts.comparable;
}
export function matrixWeeks(events:ReviewEvent[]){return [...new Set(events.map(e=>weekStart(e.occurred_on)))].sort()}
export function weeklyActivity(events:ReviewEvent[],player:ActivityPlayer,start:string,end:string){
 const output:{start:string;end:string;rate:number|null;known:number;expected:number;partial:boolean}[]=[];
 for(let day=start;day<=end;day=addDays(day,7)){
  const last=addDays(day,6)<end?addDays(day,6):end;
  const f=reviewFacts(events.filter(e=>e.occurred_on>=day&&e.occurred_on<=last),player);
  output.push({start:day,end:last,rate:f.comparable?f.rate:null,known:f.known,expected:f.expected,partial:!f.comparable});
 }
 return output;
}

type AttendanceChatReport=Pick<AnalyticsReport,"players"|"alliance_id"|"start"|"end">;
export function attendanceChatBlocks(report:AttendanceChatReport,facts:ReadonlyMap<string,Pick<ReviewFacts,"attended"|"confirmedAbsences">>){
 const rows=report.players.flatMap(p=>{
  const f=facts.get(p.fid);
  const joinedDuringPeriod=!!p.current_home_since&&p.current_home_since>=report.start&&p.current_home_since<=report.end;
  if(joinedDuringPeriod||p.group_status!=="active"||p.primary_alliance_id!==report.alliance_id||!f||!(f.attended+f.confirmedAbsences))return [];
  const name=p.nickname?.replace(/\s+/gu," ").trim()||p.fid;
  return [{fid:p.fid,name,attended:f.attended,missed:f.confirmedAbsences}];
 }).sort((a,b)=>a.attended-b.attended||b.missed-a.missed||a.name.localeCompare(b.name,"en")||a.fid.localeCompare(b.fid));
 const dates=report.start===report.end?report.start:report.start+" to "+report.end;
 const block=(title:string,group:typeof rows)=>group.length?[
  `Alliance attendance | ${dates} UTC`,
  title+" ("+group.length+")",
  ...group.map(p=>`${p.name}: ${p.attended}/${p.attended+p.missed}`),
 ].join("\n"):"";
 return {
  zero:block("No confirmed attendance",rows.filter(p=>p.attended===0)),
  attended:block("Confirmed attendance (lowest first)",rows.filter(p=>p.attended>0)),
 };
}
