import type {AnalyticsReport,Counts,Metrics,ActivityCell,EventKind} from "./analytics";
import type {OverallRow} from "./overall";
export type TrendKind=EventKind;
export type DashboardKind=EventKind|"overall";
export function dimension(kind:EventKind):keyof Metrics{return kind==="alliance_championship"?"registration":kind==="bear_trap"?"attendance":kind==="alliance_mobilization"?"points":"reliability"}
export function combineCounts(values:(Counts|undefined)[]):Counts{const c={positive:0,negative:0,unknown:0,excused:0,known:0,rate:null as number|null};for(const v of values){if(v)for(const k of ["positive","negative","unknown","excused","known"] as const)c[k]+=v[k]}c.rate=c.known?Math.round(c.positive/c.known*10000)/100:null;return c}
export function eventCounts(report:AnalyticsReport,kind:EventKind){const key=dimension(kind);if(key==="points")return undefined;return combineCounts(report.events.filter(e=>e.event_type===kind).map(e=>e.metrics[key] as Counts|undefined))}
export function allianceParticipation(report:AnalyticsReport,kind:"bear_trap"|"foundry"|"canyon"){
 const events=report.events.filter(e=>e.event_type===kind);
 const summaries=events.flatMap(e=>e.participation?[e.participation]:[]);
 return {events:events.length,missing:events.length-summaries.length,
  eligible:summaries.reduce((n,s)=>n+s.eligible,0),
  unresolved:summaries.reduce((n,s)=>n+s.unresolved_home,0),
  sessions:summaries.reduce((n,s)=>n+s.session_count,0),
  completeCycles:summaries.reduce((n,s)=>n+(s.complete_cycles??0),0),
  conflicts:summaries.reduce((n,s)=>n+s.conflicting_legions,0),
  registration:combineCounts(summaries.map(s=>s.registration)),
  attendance:combineCounts(summaries.map(s=>s.attendance))};
}
// Share the card's per-event roster projection with the game-chat export.
export function eventParticipationCounts(event:AnalyticsReport["events"][number]){
 const source=event.event_type==="alliance_championship"?event.chat_participation:event.participation;
 return {registration:source?.registration,attendance:source?.attendance,unresolved:source?.unresolved_home??0};
}
// Overview cards report people in one published event, never sums of rosters.
function eventsNewestFirst(report:AnalyticsReport,kind:EventKind){
 return report.events.filter(e=>e.event_type===kind).sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on)||b.id.localeCompare(a.id));
}
export function battleParticipationEvents(report:AnalyticsReport,kind:"foundry"|"canyon"){
 return eventsNewestFirst(report,kind).map(e=>({id:e.id,date:e.occurred_on,participation:e.participation}));
}
// The overview uses the reviewed roster for each Championship, not a sum
// of registration opportunities across events.
export function championshipRegistrations(report:AnalyticsReport){
 return eventsNewestFirst(report,"alliance_championship").map(e=>({
  id:e.id,date:e.occurred_on,registration:eventParticipationCounts(e).registration
 }));
}
// Each Bear cycle has its own historical primary-alliance population.
export function bearParticipationCycles(report:AnalyticsReport){
 return eventsNewestFirst(report,"bear_trap").map(e=>({
  id:e.id,date:e.occurred_on,eligible:e.participation?.eligible??null,
  attendance:eventParticipationCounts(e).attendance,unresolved:e.participation?.unresolved_home??e.unknown_home_players,
  traps:e.participation?.session_count??e.session_count,complete:e.participation?.complete_cycles===1
 }));
}
export function trend(report:AnalyticsReport,kind:EventKind){
 return report.events.filter(e=>e.event_type===kind).map(e=>{
  const c=eventParticipationCounts(e), counts=kind==="alliance_championship"?c.registration:c.attendance, points=e.metrics.points;
  return {id:e.id,date:e.occurred_on,value:kind==="alliance_mobilization"?(points?.samples?points.average:null):(counts?.rate??null),known:kind==="alliance_mobilization"?(points?.samples??0):(counts?.known??0)};
 });
}
export const heatLabels:Record<ActivityCell,string>={positive:"Confirmed positive",negative:"Confirmed negative",excused:"Excused / no duty",unknown:"Unknown / no record",mixed:"Mixed outcomes",recorded:"Score recorded",not_registered:"Not registered / missed",no_show:"Registered / no-show",present_no_show:"Present in one legion / missed another commitment"};
export const heatMarks:Record<ActivityCell,string>={positive:"+",negative:"−",excused:"E",unknown:"·",mixed:"±",recorded:"R",not_registered:"NR",no_show:"NS",present_no_show:"+!"};
export function heatCell(event:AnalyticsReport["events"][number],fid:string):ActivityCell{return event.activity_cells?.[fid]??"unknown"}

export function heatmapEvents(report:AnalyticsReport,kind:DashboardKind){
 return report.events.filter(e=>kind==="overall"||e.event_type===kind).slice(-40);
}
export function overallDistribution(rows:OverallRow[]){
 const bins=[{label:"0–<25",count:0},{label:"25–<50",count:0},{label:"50–<75",count:0},{label:"75–100",count:0}];
 let scored=0,unscored=0;
 for(const row of rows){
  if(row.score===null){unscored++;continue}
  bins[Math.min(3,Math.max(0,Math.floor(row.score/25)))].count++;
  scored++;
 }
 return {bins,scored,unscored};
}


export function foundryPerformance(report:AnalyticsReport){
 const events=report.events.filter(e=>e.event_type==="foundry");
 const battles=events.flatMap(e=>(e.foundry_battles??[]).map(b=>({...b,date:e.occurred_on,eventId:e.id})));
 const outcomes=(rows:typeof battles)=>{const wins=rows.filter(b=>b.outcome==="victory").length,losses=rows.filter(b=>b.outcome==="defeat").length;return {wins,losses,unknown:rows.length-wins-losses,rate:wins+losses?Math.round(wins/(wins+losses)*10000)/100:null}};
 return {...outcomes(battles),battles,byLegion:{legion_1:outcomes(battles.filter(b=>b.session_key==="legion_1")),legion_2:outcomes(battles.filter(b=>b.session_key==="legion_2"))},attendance:combineCounts(events.map(e=>e.metrics.attendance)),registration:combineCounts(events.map(e=>e.metrics.registration)),missedUnregistered:events.reduce((n,e)=>n+(e.metrics.missed_unregistered??0),0),missedRegistered:events.reduce((n,e)=>n+(e.metrics.missed_registered??0),0)};
}
