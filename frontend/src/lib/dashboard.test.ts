import {expect,it} from "vitest";
import {battleParticipationEvents,combineCounts,championshipRegistrations,heatCell,heatmapEvents,overallDistribution,foundryPerformance} from "./dashboard";
import type {AnalyticsReport} from "./analytics";
it("weights known outcomes, not event percentages",()=>{const c=combineCounts([{positive:1,negative:0,known:1,unknown:2,excused:0,rate:100},{positive:0,negative:9,known:9,unknown:0,excused:1,rate:0}]);expect(c.rate).toBe(10);expect(c.unknown).toBe(2)});
it("does not turn missing evidence into zero or absence",()=>{expect(combineCounts([]).rate).toBeNull();const e:AnalyticsReport["events"][number]={id:"event-1",event_type:"bear_trap",occurred_on:"2026-11-25",recorded_players:1,unknown_home_players:0,metrics:{observed_events:1,observed_sessions:1},session_count:1,activity_cells:{x:"positive"}};expect(heatCell(e,"y")).toBe("unknown");expect(heatCell(e,"x")).toBe("positive")});

import type {OverallRow} from "./overall";
it("shows all event types in overall mode and retains the last 40 events",()=>{
 const events=Array.from({length:42},(_,i)=>({id:String(i),event_type:i%2?"bear_trap":"alliance_championship",occurred_on:"2026-11-25",recorded_players:0,unknown_home_players:0,metrics:{observed_events:0,observed_sessions:0},session_count:0,activity_cells:{}}));
 const report={events} as AnalyticsReport;
 expect(heatmapEvents(report,"overall").map(e=>e.id)).toEqual(events.slice(2).map(e=>e.id));
 expect(heatmapEvents(report,"bear_trap").every(e=>e.event_type==="bear_trap")).toBe(true);
});
it("distributes real zero and 100 without counting missing scores",()=>{
 const rows=[{score:0},{score:25},{score:74},{score:100},{score:null}] as OverallRow[];
 const d=overallDistribution(rows);
 expect(d.bins.map(b=>b.count)).toEqual([1,1,1,1]);
 expect([d.scored,d.unscored]).toEqual([4,1]);
});

it("counts known legion outcomes, not events, and excludes unknown from win rate",()=>{
 const event={id:"e",event_type:"foundry",occurred_on:"2026-11-29",recorded_players:0,unknown_home_players:0,metrics:{observed_events:1,observed_sessions:2},session_count:2,activity_cells:{},foundry_battles:[{session_key:"legion_1",started_at:"2026-11-29",alliance_id:"a",outcome:"victory" as const},{session_key:"legion_2",started_at:"2026-11-29",alliance_id:"a",outcome:"defeat" as const}]};
 const s=foundryPerformance({events:[event,{...event,id:"e2",foundry_battles:[{session_key:"legion_1",started_at:"2026-11-30",alliance_id:"a"}]}]} as AnalyticsReport);
 expect([s.wins,s.losses,s.unknown,s.rate]).toEqual([1,1,1,50]);expect(s.byLegion.legion_1.rate).toBe(100);
});

it("combines event player counts rather than legion counts and preserves unknown coverage",async()=>{
 const {allianceParticipation}=await import("./dashboard");
 const {participationReport}=await import("./analytics");
 const count=(positive:number,negative:number,unknown=0)=>({positive,negative,unknown,excused:0,known:positive+negative,rate:positive+negative?100*positive/(positive+negative):null});
 const base={id:"f",event_type:"foundry",occurred_on:"2026-01-01",recorded_players:101,unknown_home_players:0,metrics:{observed_events:101,observed_sessions:59,reliability:count(48,11)},session_count:2,activity_cells:{},participation:{eligible:101,unresolved_home:0,session_count:2,conflicting_legions:1,registration:count(59,42),attendance:count(50,9)}};
 const data={events:[base,{...base,id:"f2",participation:{...base.participation,eligible:10,registration:count(3,5,2),attendance:count(2,0,1)}},{...base,id:"m",event_type:"alliance_mobilization"}]} as AnalyticsReport;
 const s=allianceParticipation(data,"foundry");
 expect([s.registration.positive,s.registration.known,s.registration.unknown,s.attendance.positive,s.attendance.known,s.attendance.unknown,s.conflicts]).toEqual([62,109,2,52,61,1,2]);
 expect(s.registration.rate).toBe(56.88);expect(s.attendance.rate).toBe(85.25);
 expect(participationReport(data).published_events).toBe(2);
 expect(participationReport(data).events.map(e=>e.id)).toEqual(["f","f2"]);
});

it("keeps Bear player populations separate across dates, not multiplied by traps or cycles",async()=>{
 const {bearParticipationCycles}=await import("./dashboard");
 const event=(id:string,date:string,positive:number,eligible:number)=>({
  id,event_type:"bear_trap",occurred_on:date,recorded_players:eligible,unknown_home_players:0,
  metrics:{observed_events:eligible,observed_sessions:eligible},session_count:3,activity_cells:{},
  participation:{eligible,unresolved_home:0,session_count:3,conflicting_legions:0,complete_cycles:1,
   attendance:{positive,negative:eligible-positive,known:eligible,unknown:0,excused:0,rate:Math.round(positive/eligible*10000)/100}}
 });
 const report={events:[event("middle","2026-11-25",48,102),event("latest","2026-11-27",54,102),event("old","2026-11-23",42,101)]} as AnalyticsReport;
 const cycles=bearParticipationCycles(report);
 expect(cycles.map(c=>[c.id,c.eligible,c.attendance?.positive,c.traps])).toEqual([["latest",102,54,3],["middle",102,48,3],["old",101,42,3]]);
 expect(cycles[0].attendance?.rate).toBe(52.94);
 expect(bearParticipationCycles({events:[]} as unknown as AnalyticsReport)).toEqual([]);
 const missing={...report.events[0],participation:undefined};
 expect(bearParticipationCycles({...report,events:[missing]})[0].eligible).toBeNull();
});

it("lists Championship registration against each reviewed historical roster",()=>{
 const event=(id:string,event_type:string,occurred_on:string,positive:number,eligible:number)=>{
  const registration={positive,negative:eligible-positive,known:eligible,unknown:0,excused:0,rate:Math.round(positive/eligible*10000)/100};
  return {id,event_type,occurred_on,session_count:1,recorded_players:eligible,unknown_home_players:0,activity_cells:{},
   metrics:{observed_events:eligible,observed_sessions:eligible,registration:{...registration,known:eligible+12}},
   chat_participation:{eligible,unresolved_home:0,registration}};
 };
 const old=event("old","alliance_championship","2026-11-25",88,100);
 const recent=event("recent","alliance_championship","2026-12-02",89,103);
 const bear=event("bear","bear_trap","2026-12-03",10,101);
 const report={events:[old,bear,recent]} as unknown as AnalyticsReport;
 expect(championshipRegistrations(report).map(e=>[e.id,e.registration?.positive,e.registration?.known])).toEqual([["recent",89,103],["old",88,100]]);
 expect(championshipRegistrations({...report,events:[bear]})).toEqual([]);
 expect(championshipRegistrations({...report,events:[{...recent,chat_participation:undefined},old]})[0].registration).toBeUndefined();
});

it("keeps each battle roster separate for both Foundry and Canyon",()=>{
 const battle=(id:string,event_type:string,occurred_on:string,eligible:number)=>({
  id,event_type,occurred_on,recorded_players:eligible,unknown_home_players:0,session_count:2,activity_cells:{},
  metrics:{observed_events:eligible,observed_sessions:eligible},
  participation:{eligible,unresolved_home:0,session_count:2,conflicting_legions:0}
 });
 const old=battle("old","foundry","2026-11-25",99), latest=battle("latest","foundry","2026-12-02",101);
 const canyon=battle("canyon","canyon","2026-11-26",102), unreviewed=battle("unreviewed","canyon","2026-12-03",103);
 const report={events:[old,latest,canyon,{...unreviewed,participation:undefined}]} as unknown as AnalyticsReport;
 expect(battleParticipationEvents(report,"foundry").map(e=>[e.id,e.participation?.eligible])).toEqual([["latest",101],["old",99]]);
 expect(battleParticipationEvents(report,"canyon").map(e=>[e.id,e.participation?.eligible])).toEqual([["unreviewed",undefined],["canyon",102]]);
});
