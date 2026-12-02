import {getLocale,setLocale} from "./i18n";
import {expect,it} from "vitest";
import {buildChatReport,chatLength,splitChatReport,validReportRange} from "./chatReport";
import type {AnalyticsReport,Counts} from "./analytics";
const counts=(positive:number,negative:number,unknown=0,excused=0):Counts=>({positive,negative,known:positive+negative,unknown,excused,rate:positive+negative?100*positive/(positive+negative):null});
const event=(id:string,event_type:string,occurred_on:string,chat_participation:AnalyticsReport["events"][number]["chat_participation"]):AnalyticsReport["events"][number]=>({id,event_type,occurred_on,chat_participation,recorded_players:0,unknown_home_players:0,metrics:{observed_events:0,observed_sessions:0},session_count:3,activity_cells:{}});
const battle={eligible:102,unresolved_home:0,applicants:null,assigned:59,assignment_complete:true,attendance:counts(48,10,0,1),legions:[{key:"legion_1" as const,assigned:30,assignment_complete:true,attendance:counts(26,4),outcome:"victory" as const},{key:"legion_2" as const,assigned:29,assignment_complete:true,attendance:counts(22,6,0,1),outcome:"defeat" as const}]};
const fixture:AnalyticsReport={group_id:"g",alliance_id:"a",start:"2026-11-25",end:"2026-12-01",published_events:5,coverage:{events_with_sessions:5,events_without_sessions:0},chat_overall:{members:102,active_participants:94,all_eligible_events:27},players:[],events:[
 event("b1","bear_trap","2026-11-26",{eligible:102,unresolved_home:0,complete:true,attendance:counts(48,54)}),
 event("b2","bear_trap","2026-11-28",{eligible:101,unresolved_home:0,complete:true,attendance:counts(56,45)}),
 event("f","foundry","2026-11-29",battle),event("c","canyon","2026-11-30",{...battle,legions:[{...battle.legions[0],rank:1},{...battle.legions[1],rank:3}]}),event("m","alliance_mobilization","2026-11-30",undefined)]};
it("uses separate cycle rosters and unique selected registration against historical eligible roster",()=>{
 const text=buildChatReport(fixture,"compact");
 expect(text).toContain("VZN Activity Report | 25.11.2026 - 01.12.2026");
 expect(text).toContain("Attended: 48/102 (47.1%)");
 expect(text).toContain("Attended: 56/101 (55.4%)");
 expect(text).toContain("Registered: 59/102 (57.8%)\nAttended: 48/59 (81.4%)");
 expect(text).toContain("Members: 102\nActive participants: 94\nAttended all eligible events: 27");
 expect(text).not.toMatch(/Legion|Victory|Mobilization|https|Published events|No confirmed activity|Weekly/);
 expect(text).not.toContain("Assigned:");
 expect(text.match(/Registered: 59\/102/g)).toHaveLength(2);
 const detailed=buildChatReport(fixture,"detailed");
 expect(detailed).toContain("Legion 2 - Defeat\nRegistered: 29 | Attended: 22/29");
 expect(detailed).toContain("Legion 1 - 1st place");
 expect(detailed).toContain("Legion 2 - 3rd place");
});
it("does not substitute unscoped legacy totals, unknown outcomes or no score with zero",()=>{
 const old={...fixture,chat_overall:undefined,events:[event("f","foundry","2026-11-29",undefined)]};
 expect(buildChatReport(old,"compact")).toContain("Registered: N/A\nAttended: N/A");
 expect(buildChatReport(old,"compact")).toContain("Members: N/A");
 expect(buildChatReport({...fixture,events:[]},"compact")).toContain("No published activity in this period.");
 expect(buildChatReport(fixture,"compact")).toContain("Average Overall Score: N/A");
});
it("counts actual copy payload including numbering, preserves intact event blocks where possible",()=>{
 expect(splitChatReport("x".repeat(512))).toEqual(["x".repeat(512)]);
 expect(splitChatReport("  ")).toEqual([]);
 const a="A".repeat(300),b="B".repeat(300);
 expect(splitChatReport(a+"\n\n"+b)).toEqual(["(1/2)\n"+a,"(2/2)\n"+b]);
 const unicode="🐻".repeat(600);
 const messages=splitChatReport(unicode);
 expect(messages.every(m=>chatLength(m)<=512)).toBe(true);
 expect(messages.map(m=>m.replace(/^\(\d+\/\d+\)\n/,"")).join("")).toBe(unicode);
 const year=Array.from({length:366},(_,i)=>"Event "+i+"\n"+"x".repeat(70)).join("\n\n");
 expect(splitChatReport(year).every(m=>chatLength(m)<=512)).toBe(true);
});
it("validates inclusive UTC calendar range including leap days and invalid dates",()=>{
 expect(validReportRange("2024-01-01","2024-12-31","2026-12-01")).toBe(true);
 expect(validReportRange("2024-01-01","2025-01-01","2026-12-01")).toBe(false);
 expect(validReportRange("2026-02-30","2026-03-01","2026-12-01")).toBe(false);
 expect(validReportRange("2026-12-01","2026-12-02","2026-12-01")).toBe(false);
});

it("keeps partial selection recorded-only and does not invent a registration count",()=>{
 const report=(p:AnalyticsReport["events"][number]["chat_participation"])=>buildChatReport({...fixture,events:[event("f","foundry","2026-11-29",p)]},"compact");
 expect(report({...battle,eligible:101,assignment_complete:false})).toContain("Registered: 59/101 (58.4%) recorded");
 expect(report({...battle,assigned:null,assignment_complete:false})).toContain("Registered: N/A");
 expect(report({...battle,assigned:0,assignment_complete:true})).toContain("Registered: 0/102 (0%)");
 expect(report({...battle,assigned:0,eligible:0})).toContain("Registered: N/A");
});

it("reports confirmed Championship registration and leaves missing Canyon placement unknown",()=>{
 const report={...fixture,events:[event("ch","alliance_championship","2026-11-29",{eligible:104,unresolved_home:0,registration:counts(89,13,0,2)}),event("c","canyon","2026-11-30",battle)]};
 const detailed=buildChatReport(report,"detailed");
 expect(detailed).toContain("Championship\nRegistered: 89/104 (85.6%)");
 expect(detailed).toContain("Legion 1 - Unknown place");
 expect(detailed).not.toContain("Legion 1 - Victory");
});

it("keeps every event block free of diagnostic lines in both formats",()=>{
 const report={...fixture,events:[
  event("b","bear_trap","2026-11-26",{eligible:104,unresolved_home:3,complete:true,attendance:counts(50,52,1,1)}),
  event("ch","alliance_championship","2026-11-27",{eligible:104,unresolved_home:2,registration:counts(50,52,0,2)}),
  event("f","foundry","2026-11-29",{...battle,unresolved_home:4,conflicting_legions:1,unassigned_present:1}),
 ]};
 const compact=buildChatReport(report,"compact");
 expect(compact.split("\n\n").slice(1,-1)).toEqual([
  "Bear Hunt 26.11\nAttended: 50/104 (48.1%)",
  "Championship\nRegistered: 50/104 (48.1%)",
  "Foundry\nRegistered: 59/102 (57.8%)\nAttended: 48/59 (81.4%)",
 ]);
 for(const format of ["compact","detailed"] as const){
  expect(buildChatReport(report,format)).not.toMatch(/Eligible:|excused|unresolved home|No-shows:|Conflicting assignments:|Unmatched attendance:|\d+ scored/);
 }
});

it("uses all selected Canyon players as the attendance denominator, including unknown and excused",()=>{
 const canyon={...battle,assigned:57,attendance:counts(45,11,0,1),legions:[{...battle.legions[0],assigned:39,attendance:counts(29,9,0,1),rank:2 as const},{...battle.legions[1],assigned:18,attendance:counts(16,2),rank:2 as const}]};
 for(const format of ["compact","detailed"] as const){
  const text=buildChatReport({...fixture,events:[event("c","canyon","2026-11-30",canyon)]},format);
  expect(text).toContain("Registered: 57/102 (55.9%)\nAttended: 45/57 (78.9%)");
  if(format==="detailed")expect(text).toContain("Registered: 39 | Attended: 29/39 (74.4%)");
 }
 const unknown={...canyon,attendance:counts(45,11,1)};
 expect(buildChatReport({...fixture,events:[event("c","canyon","2026-11-30",unknown)]},"compact")).toContain("Attended: 45/57 (78.9%)");
 expect(buildChatReport({...fixture,events:[event("c","canyon","2026-11-30",{...canyon,attendance:undefined})]},"compact")).toContain("Attended: N/A");
});

it("does not translate or change the game-chat payload with the portal locale",async()=>{
 const original=getLocale();
 try{
  await setLocale("en");const english=buildChatReport(fixture,"detailed");
  await setLocale("ru");expect(buildChatReport(fixture,"detailed")).toBe(english);
  expect(splitChatReport(english).every(message=>chatLength(message)<=512)).toBe(true);
 }finally{await setLocale(original)}
});
