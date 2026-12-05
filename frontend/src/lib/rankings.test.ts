import {expect,it} from "vitest";
import {options,overallRankingPositions,primaryRankingReport,rankingRows,sortRows} from "./rankings";
import {overallRows} from "./overall";
import type {ActivityPlayer,AnalyticsReport,Counts,Metrics} from "./analytics";
const blank:Metrics={observed_events:0,observed_sessions:0};
const counts=(positive:number,negative:number,unknown=0,excused=0):Counts=>({positive,negative,unknown,excused,known:positive+negative,rate:positive+negative?100*positive/(positive+negative):null});
function player(fid:string,m:Partial<ActivityPlayer["metrics"]>):ActivityPlayer{return {fid,nickname:fid,group_status:"active",primary_alliance_id:"a",metrics:{bear_trap:blank,alliance_championship:blank,alliance_mobilization:blank,foundry:blank,canyon:blank,...m}}}
function report(players:ActivityPlayer[],kind:string,n:number):AnalyticsReport{return {group_id:"g",alliance_id:"a",start:"2026-01-01",end:"2026-01-30",published_events:n,players,events:Array.from({length:n},(_,i)=>({id:String(i),event_type:kind,occurred_on:"2026-01-01",recorded_players:players.length,unknown_home_players:0,metrics:blank,session_count:1,activity_cells:{}})),coverage:{events_with_sessions:n,events_without_sessions:0}}}
it("ranks exact decimal totals and ties while preserving missing versus zero",()=>{
 const p=(fid:string,total:string|null)=>player(fid,{bear_trap:{...blank,damage:{samples:total===null?0:1,total,average:null,maximum:null}}});
 const rows=rankingRows(report([p("a","9007199254740993"),p("b","9007199254740992"),p("c","0"),p("d",null),p("e","9007199254740993")],"bear_trap",1),options.contribution[0],"total");
 expect(sortRows(rows,"rank",false).map(r=>[r.player.fid,r.rank])).toEqual([["a",1],["e",1],["b",3],["c",4],["d",null]]);
 expect(sortRows(rows,"value",false).map(r=>r.player.fid)).toEqual(["c","b","a","e","d"]);
});
it("ranks known attendance while retaining partial coverage",()=>{
 const p=(fid:string,n:number,c:Counts)=>player(fid,{bear_trap:{observed_events:n,observed_sessions:n,attendance:c}});
 const rows=rankingRows(report([p("partial",1,counts(1,0)),p("unknown",3,counts(1,0,2)),p("covered",3,counts(2,1)),p("excused",3,counts(2,0,0,1)),p("zero",3,counts(0,3))],"bear_trap",3),options.attendance[0],"total");
 expect(sortRows(rows,"rank",false).map(r=>[r.player.fid,r.rank])).toEqual([["excused",1],["partial",1],["unknown",1],["covered",4],["zero",5]]);
 expect(rows[0].value).toBe(100);expect(rows[0].missing).toBe(2);expect(rows[0].complete).toBe(false);
});
it("reliability ranks known commitments and does not count unknown registration",()=>{
 const p=(fid:string,reg:Counts,rel:Counts)=>player(fid,{foundry:{observed_events:2,observed_sessions:2,registration:reg,reliability:rel}});
 const rows=rankingRows(report([p("known",counts(1,1),counts(0,1)),p("partial",counts(1,0,1),counts(1,0)),p("no-duty",counts(0,2),counts(0,0))],"foundry",2),options.reliability[0],"total");
 expect(rows.map(r=>[r.player.fid,r.rank,r.registered])).toEqual([["known",2,1],["partial",1,1],["no-duty",null,0]]);
});

it("ranks a newcomer on personal eligible events, not verified outside dates",()=>{
 const p=player("new",{bear_trap:{observed_events:1,observed_sessions:1,attendance:counts(1,0)}});
 const d=report([p],"bear_trap",2);
 d.events[0].personal_activity={new:{home:"outside",outcome:"unknown",recorded:false,registration:null,partial_battle:false}};
 d.events[1].personal_activity={new:{home:"primary",outcome:"positive",recorded:true,registration:null,partial_battle:false}};
 const row=rankingRows(d,options.attendance[0],"total")[0];
 expect([row.expected,row.missing,row.rank]).toEqual([1,0,1]);
 d.events[0].personal_activity.new.home="unresolved";
 const partial=rankingRows(d,options.attendance[0],"total")[0];
 expect([partial.rank,partial.complete]).toEqual([1,false]);
});

it("keeps saved unverified results separate from observed eligible numerator",()=>{
 const p=player("new",{bear_trap:{observed_events:2,observed_sessions:2,damage:{samples:2,total:"9",average:4.5,maximum:5},attendance:counts(2,0)}});
 const d=report([p],"bear_trap",2);
 d.events[0].personal_activity={new:{home:"unresolved",outcome:"positive",recorded:true,registration:null,partial_battle:false}};
 d.events[1].personal_activity={new:{home:"primary",outcome:"positive",recorded:true,registration:null,partial_battle:false}};
 const row=rankingRows(d,options.attendance[0],"total")[0];
 expect([row.expected,row.observedEligible,row.unverifiedRecorded,row.rank]).toEqual([1,1,1,1]);
});

it("ranks only current primary members, including a player with one known outcome",()=>{
 const r=report([player("one",{bear_trap:{...blank,observed_events:2,attendance:counts(1,0,0,1)}}),player("two",{bear_trap:{...blank,observed_events:2,attendance:counts(1,1)}}),{...player("guest",{}),primary_alliance_id:"academy"},{...player("former",{}),group_status:"inactive"}],"bear_trap",2);
 const scoped=primaryRankingReport(r,"a");
 expect(scoped.players.map(p=>p.fid)).toEqual(["one","two"]);
 expect(primaryRankingReport(r,null).players).toEqual([]);
 const rows=rankingRows(scoped,options.attendance[0],"total");
 expect(rows.map(r=>[r.rank,r.value,r.counts?.known])).toEqual([[1,100,1],[2,50,2]]);
});
it("ranks a single recorded damage score without treating missing damage as zero",()=>{
 const p=(fid:string,total:string,samples:number)=>player(fid,{bear_trap:{...blank,damage:{samples,total,average:null,maximum:null}}});
 const rows=rankingRows(report([p("one","500",1),p("two","100",2)],"bear_trap",2),options.contribution[0],"total");
 expect(rows.map(r=>[r.rank,r.value])).toEqual([[1,"500"],[2,"100"]]);
});
it("ranks the unchanged overall score best-first without assigning a place to a provisional or missing score",()=>{
 const b={...blank,attendance:counts(3,0)},f={...blank,attendance:counts(2,1),reliability:counts(2,1)};
 const p=(fid:string,metrics:Partial<ActivityPlayer["metrics"]>)=>({...player(fid,metrics),overall_coverage:{expected:3,resolved:3,unknown:0,unobserved:0,outside:0,unresolved_home:0,unverified_evidence:0,excused:0,partial_battles:0,last_activity:null}});
 const reportRows=overallRows(report([p("partial",{bear_trap:b}),p("score",{bear_trap:b,foundry:f}),p("lower",{foundry:{...f,attendance:counts(1,2),reliability:counts(0,3)}}),p("missing",{})],"bear_trap",3));
 expect(reportRows.find(r=>r.player.fid==="partial")?.score).toBe(100);
 expect([...overallRankingPositions(reportRows)]).toEqual([["score",1],["lower",2]]);
});

it("ranks confirmed Foundry attendance and confirmed absence from one published battle, not missing outcomes",()=>{
 const p=(fid:string,attendance:Counts)=>player(fid,{foundry:{observed_events:1,observed_sessions:1,attendance}});
 const data=report([p("present",counts(1,0)),p("absent",counts(0,1)),p("missing",counts(0,0,1)),p("excused",counts(0,0,0,1))],"foundry",1);
 data.events[0].foundry_review_complete=false;
 data.events[0].personal_activity=Object.fromEntries(data.players.map((p,i)=>[p.fid,{home:"primary" as const,outcome:(["positive","negative","unknown","excused"] as const)[i],recorded:true,registration:null,partial_battle:true}]));
 const rows=rankingRows(data,options.attendance.find(o=>o.key==="foundry")!,"total");
 expect(rows.map(r=>[r.rank,r.value])).toEqual([[1,100],[2,0],[null,null],[null,null]]);
});

it("ranks known Championship registrations across two events despite incomplete player coverage",()=>{
 const p=(fid:string,registration:Counts)=>player(fid,{alliance_championship:{observed_events:1,observed_sessions:1,registration}});
 const data=report([p("registered",counts(1,0,1)),p("not-registered",counts(0,1,1)),p("missing",counts(0,0,2))],"alliance_championship",2);
 data.events[0].personal_activity={registered:{home:"primary",outcome:"positive",recorded:true,registration:"positive",partial_battle:false}};
 data.events[1].personal_activity={registered:{home:"unresolved",outcome:"unknown",recorded:false,registration:null,partial_battle:false}};
 const rows=rankingRows(data,options.attendance.find(o=>o.key==="champ")!,"total");
 expect(rows.map(r=>[r.rank,r.value,r.complete])).toEqual([[1,100,false],[2,0,false],[null,null,false]]);
});
