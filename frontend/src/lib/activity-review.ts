import type {ActivityCell,ActivityPlayer,AnalyticsReport,PersonalActivityCell} from "./analytics";
import {participationKinds} from "./analytics";
import type {CalendarOccurrence} from "./calendar";
import {addDays,utcDay} from "./calendar";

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
export function reviewFacts(events:ReviewEvent[],player:ActivityPlayer){
 let partial=false,attended=0,registered=0,missed=0,notSelected=0,noShows=0,unknown=0,outside=0,excused=0,known=0,positives=0,expected=0;
 let lastParticipation:string|null=null,lastRegistration:string|null=null;
 const dates=new Map<string,ReviewState[]>();
 for(const event of events){
  const cell=personalCell(event,player.fid),state=reviewState(cell),champ=event.event_type==="alliance_championship";
  // Saved positive evidence remains visible even when the historical home is unresolved.
  if(cell.home!=="outside"&&positive(cell.outcome)&&!champ){attended++;lastParticipation=event.occurred_on}
  if(cell.home!=="outside"&&(cell.registration==="positive"||champ&&positive(cell.outcome))){registered++;lastRegistration=event.occurred_on}
  if(cell.home==="outside"){outside++;continue}
  if(cell.home==="primary"){expected++;if(cell.partial_battle)partial=true}
  if(state==="excused"){excused++;continue}
  if(state==="unresolved"||state==="unknown"||state==="unobserved"||state==="mixed")unknown++;
  else if(positive(cell.outcome)){known++;positives++}
  else if(negative(cell.outcome)){known++;if(!champ)missed++}
  if(state==="not_registered")notSelected++;
  if(state==="no_show"||state==="present_no_show")noShows++;
  if(!champ){const old=dates.get(event.occurred_on)??[];old.push(state);dates.set(event.occurred_on,old)}
 }
 // UTC day precision: a day with any presence or uncertain outcome breaks a
 // streak. Outside and excused days are not opportunities. Do not invent order
 // among events on the same UTC date.
 let streak=0;
 for(const states of dates.values()){
  if(states.every(s=>s==="negative"||s==="no_show"||s==="not_registered"))streak++;
  else streak=0;
 }
 return {attended,registered,missed,notSelected,noShows,unknown,outside,excused,known,positives,expected,streak,lastParticipation,lastRegistration,
  rate:known?100*positives/known:null,comparable:!partial&&known>=3&&unknown===0&&expected===known+excused};
}
export type ReviewFacts=ReturnType<typeof reviewFacts>;
export function trend(current:ReviewFacts,previous:ReviewFacts|undefined){return current.comparable&&previous?.comparable&&current.rate!==null&&previous.rate!==null?current.rate-previous.rate:null}
export type ReviewFilter="all"|"noParticipation"|"missed"|"noShows"|"unknown"|"new"|"decline";
export function matchesReview(filter:ReviewFilter,facts:ReviewFacts,p:ActivityPlayer,start:string,end:string,delta:number|null){
 switch(filter){
 case "noParticipation":return facts.attended===0;
 case "missed":return facts.missed>0;
 case "noShows":return (p.metrics.foundry.no_shows??0)+(p.metrics.canyon.no_shows??0)>0;
 case "unknown":return facts.unknown>0||facts.known===0;
 case "new":return !!p.current_home_since&&p.current_home_since>=start&&p.current_home_since<=end;
 case "decline":return delta!==null&&delta<0;
 default:return true;
 }
}
export function previousPeriod(start:string,end:string){const days=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;return {start:addDays(start,-days),end:addDays(start,-1)}}
export function calendarRanges(start:string,end:string){const ranges:{start:string;end:string}[]=[];const exclusive=addDays(end,1);for(let from=start;from<exclusive;){const next=addDays(from,93);const to=next<exclusive?next:exclusive;ranges.push({start:from,end:to});from=to}return ranges}
export function calendarEvidence(rows:CalendarOccurrence[],start:string,end:string,now=new Date()){
 const today=utcDay(now),time=now.getTime();
 const completed=rows.filter(r=>r.scope==="alliance"&&participationKinds.some(k=>k===r.event_type)&&r.schedule_status!=="cancelled"&&r.confidence==="confirmed"&&r.starts_at.slice(0,10)>=start&&r.starts_at.slice(0,10)<=end
 &&(r.event_type!=="foundry"&&r.event_type!=="canyon"||!!r.entry_session_key?.startsWith("legion_")||r.review?.scope==="session"||(!r.cycle_id&&(!r.phase||/^legion [12]$/i.test(r.phase))))
 &&(r.ends_at?(r.precision==="date"?r.ends_at<=today:Date.parse(r.ends_at)<=time):r.starts_at.slice(0,10)<today));
 const unique=[...new Map(completed.map(r=>[r.id,r])).values()];
 return {total:unique.length,published:unique.filter(r=>r.review?.publication==="published").length,drafts:unique.filter(r=>r.review?.publication==="draft").length,unlinked:unique.filter(r=>!r.review).length};
}
