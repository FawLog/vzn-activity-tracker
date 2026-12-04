import {expect,it} from "vitest";
import type {BearPlan,ManualEvent,ManualRow,ManualSession} from "./types";
import {bearCycleSummary,bearOcrReconciliation,bearPlanIssues,parseExpectedTraps} from "./bearCycle";

const row=(fid:string,damage?:number):ManualRow=>({fid,nickname:fid,registration:"unknown",eligibility:"unknown",role:null,registered_by:null,attendance:"unknown",metrics:damage===undefined?{}:{damage}});
const session=(key:string,rows:ManualRow[]):ManualSession=>({id:key,session_key:key,started_at:"2026-11-29T15:00Z",revision:1,roster_complete:false,registration_complete:false,attendance_complete:false,results_complete:false,rows});
const plan:BearPlan={slots:[],expected_keys:["trap_1","trap_2"],missing_forecasts:[],revisions:{}};
it("expects both original traps and never infers an absent player from one recorded trap",()=>{
 const sessions=[session("trap_1",[row("a",100)])];
 expect(parseExpectedTraps("2, 1, 3")).toEqual(["trap_1","trap_2","trap_3"]);
 expect(parseExpectedTraps("1,1")).toBeNull();
 expect(parseExpectedTraps("0,2")).toBeNull();
 expect(bearPlanIssues(plan,sessions,["trap_1"]).join(" ")).toContain("both original traps");
 expect(bearPlanIssues(plan,sessions,plan.expected_keys).join(" ")).toContain("Record missing traps: Trap 2");
 expect(bearPlanIssues(plan,[...sessions,session("trap_2",[])],plan.expected_keys).join(" ")).toContain("Record participants for Trap 2");
 expect(bearPlanIssues(plan,[...sessions,session("trap_2",[row("a",200)])],plan.expected_keys)).toEqual([]);
});
it("allows an explicitly cancelled original slot but not a forecast or mismatched link",()=>{
 const slot:BearPlan["slots"][number]={id:"2",key:"trap_2",host_alliance_id:"host",tag:"ACA",starts_at:"2026-11-29T20:00Z",precision:"minute",confidence:"confirmed",schedule_status:"cancelled",revision:2,linked:0};
 const sessions=[session("trap_1",[row("a",100)])];
 expect(bearPlanIssues({...plan,expected_keys:["trap_1"],slots:[slot]},sessions,["trap_1"])).toEqual([]);
 expect(bearPlanIssues({...plan,missing_forecasts:["trap_2"]},sessions,plan.expected_keys).join(" ")).toContain("Resolve missing forecasts");
 expect(bearPlanIssues({...plan,slots:[{...slot,schedule_status:"scheduled"}]},[...sessions,session("trap_2",[row("a",200)])],plan.expected_keys).join(" ")).toContain("Link and confirm scheduled traps");
});
it("deduplicates attendance across hosts and separates exceptions and uncertain home",()=>{
 const event:ManualEvent={event_id:"event",event_type:"bear_trap",status:"draft",sessions:[session("trap_1",[row("a",100),row("visitor",50),row("unknown",5)]),session("trap_2",[row("a",200)])]};
 const summary=bearCycleSummary(event,"primary",{a:"primary",visitor:"host",absent:"primary",excused:"primary",noduty:"primary"},["a","absent","excused","noduty","uncertain"],["excused"],["noduty"]);
 expect(summary.managed).toEqual(["a"]);expect(summary.excluded).toEqual(["visitor"]);expect(summary.unresolved).toEqual(["unknown"]);
 expect(summary.absent).toEqual(["absent"]);expect(summary.exceptions).toEqual(["excused"]);expect(summary.ineligible).toEqual(["noduty"]);
 expect(summary.unknown).toEqual(["unknown","uncertain"]);expect(summary.conflicts).toEqual([]);
 const bad={...event,sessions:[session("trap_1",[{...row("a",100),eligibility:"no_duty"}])]};
 expect(bearCycleSummary(bad,"primary",{a:"primary"},["a"],[],[]).conflicts).toEqual(["a"]);
});


it("reconciles recognized rows without counting unmatched, excluded, or duplicate rows as players",()=>{
 const sample=(fid:string)=>({fid,nickname:fid,source:"page",include:true,match:"exact" as const,damage:100});
 const rows=[
  sample("vzn"),sample("academy"),sample("vzn"),sample("unknown-home"),
  sample("conflicting-home"),{...sample("unmatched"),fid:"",match:"unknown" as const},
  {...sample("suggestion"),match:"suggested" as const},
  {...sample("noise"),include:false},{...sample("invalid-damage"),damage:undefined},
  sample("conflicting-damage"),{...sample("conflicting-damage"),damage:200},
 ];
 const counts=bearOcrReconciliation(rows,{
  primaryId:"primary",homes:{vzn:"primary",academy:"host","conflicting-home":"primary"},
  conflicts:new Set(["conflicting-home"])
 });
 expect(counts).toEqual({recognized:11,primary:1,outside:1,unresolved:2,needsReview:5,omitted:1,duplicates:1});
 expect(counts.recognized).toBe(counts.primary+counts.outside+counts.unresolved+counts.needsReview+counts.omitted+counts.duplicates);
});
