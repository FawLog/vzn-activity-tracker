import {getLocale,setLocale} from "./i18n";
import {expect,it} from "vitest";
import {buildChatReport,chatLength,splitChatReport,validReportRange} from "./chatReport";
import {battleParticipationEvents,bearParticipationCycles,championshipRegistrations,trend} from "./dashboard";
import type {AnalyticsReport,Counts} from "./analytics";
const counts=(positive:number,negative:number,unknown=0,excused=0):Counts=>({positive,negative,known:positive+negative,unknown,excused,rate:positive+negative?100*positive/(positive+negative):null});
const event=(id:string,event_type:string,occurred_on:string,chat_participation:AnalyticsReport["events"][number]["chat_participation"]):AnalyticsReport["events"][number]=>({id,event_type,occurred_on,chat_participation,participation:chat_participation&&event_type!=="alliance_championship"?{...chat_participation,session_count:3,conflicting_legions:chat_participation.conflicting_legions??0,complete_cycles:chat_participation.complete?1:undefined}:undefined,recorded_players:0,unknown_home_players:0,metrics:{observed_events:0,observed_sessions:0},session_count:3,activity_cells:{}});
const battle={eligible:102,unresolved_home:0,applicants:null,assigned:59,assignment_complete:true,registration:counts(59,43),attendance:counts(48,10,0,1),legions:[{key:"legion_1" as const,assigned:30,assignment_complete:true,attendance:counts(26,4),outcome:"victory" as const},{key:"legion_2" as const,assigned:29,assignment_complete:true,attendance:counts(22,6,0,1),outcome:"defeat" as const}]};
const fixture:AnalyticsReport={group_id:"g",alliance_id:"a",start:"2026-11-25",end:"2026-12-01",published_events:5,coverage:{events_with_sessions:5,events_without_sessions:0},chat_overall:{members:102,active_participants:94,all_eligible_events:27},players:[],events:[
 event("b1","bear_trap","2026-11-26",{eligible:102,unresolved_home:0,complete:true,attendance:counts(48,54)}),
 event("b2","bear_trap","2026-11-28",{eligible:101,unresolved_home:0,complete:true,attendance:counts(56,45)}),
 event("f","foundry","2026-11-29",battle),event("c","canyon","2026-11-30",{...battle,legions:[{...battle.legions[0],rank:1},{...battle.legions[1],rank:3}]}),event("m","alliance_mobilization","2026-11-30",undefined)]};
it("uses separate cycle rosters and known event outcomes",()=>{
 const text=buildChatReport(fixture,"compact");
 expect(text).toContain("VZN Activity Report | 25.11.2026 - 01.12.2026");
 expect(text).toContain("Attended: 48/102 (47.06%)");
 expect(text).toContain("Attended: 56/101 (55.45%)");
 expect(text).toContain("Registered: 59/102 (57.84%)\nAttended: 48/58 (82.76%) [1 excused]");
 expect(text).toContain("Members: 102\nActive participants: 94\nAttended all eligible events: 27");
 expect(text).not.toMatch(/Legion|Victory|Mobilization|https|Published events|No confirmed activity|Weekly/);
 expect(text).not.toContain("Assigned:");
 expect(text.match(/Registered: 59\/102/g)).toHaveLength(2);
 const detailed=buildChatReport(fixture,"detailed");
 expect(detailed).toContain("Legion 2 - Defeat\nRegistered: 29 | Attended: 22/28 (78.57%) [1 excused]");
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

it("does not turn unresolved registration into an absence or invent a denominator",()=>{
 const report=(registration:Counts|undefined)=>buildChatReport({...fixture,events:[event("f","foundry","2026-11-29",{...battle,registration})]},"compact");
 expect(report(counts(59,21,21))).toContain("Registered: 59/80 (73.75%) [21 unknown]");
 expect(report(undefined)).toContain("Registered: N/A");
 expect(report(counts(0,102))).toContain("Registered: 0/102 (0%)");
 expect(report(counts(0,0,4,2))).toContain("Registered: N/A [4 unknown, 2 excused]");
});
it("reports confirmed Championship registration and leaves missing Canyon placement unknown",()=>{
 const report={...fixture,events:[event("ch","alliance_championship","2026-11-29",{eligible:104,unresolved_home:0,registration:counts(89,13,0,2)}),event("c","canyon","2026-11-30",battle)]};
 const detailed=buildChatReport(report,"detailed");
 expect(detailed).toContain("Championship\nRegistered: 89/102 (87.25%) [2 excused]");
 expect(detailed).toContain("Legion 1 - Unknown place");
 expect(detailed).not.toContain("Legion 1 - Victory");
});

it("uses the same event projection as all cards and keeps excluded outcomes explicit",()=>{
 const c=counts(50,52,1,1);
 const ch=counts(50,52,0,2);
 const f=event("f","foundry","2026-11-29",{...battle,unresolved_home:4,registration:counts(58,41,3),attendance:counts(47,10,0,1)});
 // Chat-only legion projection is deliberately different from the card roster.
 f.chat_participation=battle;
 const championship=event("ch","alliance_championship","2026-11-27",{eligible:104,unresolved_home:2,registration:ch});
 championship.metrics.registration=counts(99,1);
 const report={...fixture,events:[event("b","bear_trap","2026-11-26",{eligible:104,unresolved_home:3,complete:true,attendance:c}),championship,f]};
 expect(bearParticipationCycles(report)[0].attendance).toEqual(c);
 expect(championshipRegistrations(report)[0].registration).toEqual(ch);
 expect(trend(report,"alliance_championship")[0].known).toBe(102);
 expect(battleParticipationEvents(report,"foundry")[0].participation?.attendance).toEqual(counts(47,10,0,1));
 const compact=buildChatReport(report,"compact");
 expect(compact.split("\n\n").slice(1,-1)).toEqual([
  "Bear Hunt 26.11\nAttended: 50/102 (49.02%) [1 unknown, 1 excused]\nMembership unverified: 3 excluded",
  "Championship\nRegistered: 50/102 (49.02%) [2 excused]\nMembership unverified: 2 excluded",
  "Foundry\nRegistered: 58/99 (58.59%) [3 unknown]\nAttended: 47/57 (82.46%) [1 excused]\nMembership unverified: 4 excluded",
 ]);
});

it("uses known Canyon outcomes in both formats and keeps per-legion results separate",()=>{
 const canyon={...battle,assigned:57,registration:counts(57,45),attendance:counts(45,11,0,1),legions:[{...battle.legions[0],assigned:39,attendance:counts(29,9,0,1),rank:2 as const},{...battle.legions[1],assigned:18,attendance:counts(16,2),rank:2 as const}]};
 for(const format of ["compact","detailed"] as const){
  const text=buildChatReport({...fixture,events:[event("c","canyon","2026-11-30",canyon)]},format);
  expect(text).toContain("Registered: 57/102 (55.88%)\nAttended: 45/56 (80.36%) [1 excused]");
  if(format==="detailed")expect(text).toContain("Registered: 39 | Attended: 29/38 (76.32%) [1 excused]");
 }
 const unknown={...canyon,attendance:counts(45,11,1)};
 expect(buildChatReport({...fixture,events:[event("c","canyon","2026-11-30",unknown)]},"compact")).toContain("Attended: 45/56 (80.36%) [1 unknown]");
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
