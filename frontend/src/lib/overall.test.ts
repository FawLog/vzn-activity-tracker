import {expect,it} from "vitest";
import {overallRows,sortOverall} from "./overall";
import type {ActivityPlayer,AnalyticsReport,Counts,Metrics} from "./analytics";
const blank:Metrics={observed_events:0,observed_sessions:0};
const counts=(positive:number,negative:number,unknown=0,excused=0):Counts=>({positive,negative,unknown,excused,known:positive+negative,rate:positive+negative?100*positive/(positive+negative):null});
function player(fid:string,m:Partial<ActivityPlayer["metrics"]>={},status="active",alliance="a"):ActivityPlayer{return {fid,nickname:fid,group_status:status,primary_alliance_id:alliance,metrics:{bear_trap:blank,alliance_championship:blank,alliance_mobilization:blank,foundry:blank,canyon:blank,...m}}}
function report(players:ActivityPlayer[],events:AnalyticsReport["events"]=[]):AnalyticsReport{return {group_id:"g",alliance_id:"a",start:"2026-01-01",end:"2026-01-30",published_events:events.length,players,events,coverage:{events_with_sessions:events.length,events_without_sessions:0}}}
function event(kind:string,cells:AnalyticsReport["events"][number]["activity_cells"],points?:Record<string,string>,complete=false):AnalyticsReport["events"][number]{return {id:kind,event_type:kind,occurred_on:"2026-01-20",recorded_players:Object.keys(cells).length,unknown_home_players:0,metrics:blank,session_count:1,activity_cells:cells,contribution_points:points,contribution_complete:complete}}
it("uses 70/30 weights and ignores Mobilization, excludes damage and excused, distinguishes missed commitment",()=>{
 const p=player("p",{bear_trap:{...blank,attendance:counts(1,0,0,1),damage:{samples:1,total:"99999999",average:99999999,maximum:99999999}},foundry:{...blank,attendance:counts(0,1),reliability:counts(0,1)},alliance_championship:{...blank,registration:counts(1,0)}});
 const events=[event("bear_trap",{p:"positive"}),event("foundry",{p:"negative"}),event("alliance_championship",{p:"positive"}),event("alliance_mobilization",{p:"recorded"},{p:"10",q:"0"},true)];
 const r=overallRows(report([p],events))[0];
 expect(r.score).toBeCloseTo(70*2/3);expect(r.weight).toBe(100);expect(r.missed).toBe(1);expect(r.noShows).toBe(1);expect(r.excused).toBe(1);expect(r.lastActivity).toBe("2026-01-20");
});
it("does not turn missing evidence into zero or penalize new members",()=>{
 const p=player("p",{bear_trap:{...blank,attendance:counts(1,0)}});
 const r=overallRows(report([p,player("new"),player("old",{},"archived"),player("academy",{},"active","b")],[event("bear_trap",{p:"positive"}),event("alliance_mobilization",{p:"unknown"})]));
 expect(r.map(x=>x.player.fid)).toEqual(["p","new"]);
 expect(r[0].score).toBe(100);expect(r[0].weight).toBe(70);expect(r[0].reasons).toContain("Missing score dimensions");
 expect(r[1].score).toBeNull();expect(r[1].missed).toBe(0);
 expect(sortOverall(r,"score",false).map(x=>x.player.fid)).toEqual(["p","new"]);
});
it("ignores historical Mobilization even if it is the only result",()=>{
 const r=overallRows(report([player("low"),player("high"),player("missing")],[event("alliance_mobilization",{low:"recorded",high:"recorded"},{low:"0",high:"100"})]));
 expect(r.every(x=>x.score===null&&x.weight===0&&x.lastActivity===null)).toBe(true);
 expect(r.every(x=>!x.reasons.some(reason=>reason.includes("Mobilization")))).toBe(true);
});
it("uses individual confirmed eligibility, not the group calendar; exposes effective weights and unresolved home",()=>{
 const p={...player("p",{bear_trap:{...blank,attendance:counts(2,1)}}),overall_coverage:{expected:3,resolved:3,unknown:0,unobserved:0,outside:4,unresolved_home:1,unverified_evidence:0,excused:0,partial_battles:0,last_activity:"2026-01-21"}};
 const events=Array.from({length:8},(_,i)=>({...event("bear_trap",{}),id:String(i)}));
 const r=overallRows(report([p],events))[0];
 expect([r.observed,r.expected,r.outside,r.unresolvedHome,r.unobserved]).toEqual([3,3,4,1,0]);
 expect(r.score).toBeCloseTo(200/3);
 expect(r.effectiveWeights).toEqual({attendance:100,reliability:0});
 expect(r.lastActivity).toBe("2026-01-21");
 expect(r.reasons).toContain("Unresolved historical membership");
});
it("confirmed outside events do not reduce the score",()=>{
 const p={...player("p",{bear_trap:{...blank,attendance:counts(3,0)},foundry:{...blank,reliability:counts(1,0)}}),overall_coverage:{expected:4,resolved:4,unknown:0,unobserved:0,outside:5,unresolved_home:0,unverified_evidence:0,excused:0,partial_battles:0,last_activity:"2026-01-20"}};
 const r=overallRows(report([p],[event("alliance_mobilization",{p:"recorded"},{p:"5",q:"0"},true)]))[0];
 expect(r.score).toBe(100);expect(r.weight).toBe(100);expect(r.reasons).toEqual([]);expect(r.effectiveWeights).toEqual({attendance:70,reliability:30});
});
it("legacy payload never invents historical eligibility or scores excluded events",()=>{
 const r=overallRows(report([player("p")],[event("alliance_mobilization",{p:"recorded"},{p:"0"},true)]))[0];
 expect(r.score).toBeNull();expect(r.expected).toBe(0);expect(r.unresolvedHome).toBe(0);expect(r.reasons).toContain("Personal membership coverage unavailable");
});

it("sorts all calculated scores numerically regardless of evidence diagnostics, with missing scores last",()=>{const low=player("low",{bear_trap:{...blank,attendance:counts(0,1)}}),high=player("high",{bear_trap:{...blank,attendance:counts(3,0)},foundry:{...blank,reliability:counts(1,0)}}),missing=player("missing");const rows=overallRows(report([high,missing,low]));expect(sortOverall(rows,"score",false).map(r=>r.player.fid)).toEqual(["low","high","missing"]);expect(sortOverall(rows,"score",true).map(r=>r.player.fid)).toEqual(["high","low","missing"]);});
