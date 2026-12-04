import { expect,it } from "vitest";
import { previewRowKey, canyonReviewRows, summarizeReview, reviewRowIssue, reviewImportState,type ReviewRow } from "./ocrReview";
const row=(fid:string,nickname:string,extra:Partial<ReviewRow>={}):ReviewRow=>({fid,nickname,source:"a.png",include:true,match:"exact",...extra});
it("deduplicates by FID rather than OCR name for championship",()=>{
 const r=summarizeReview([row("1","Sora"),row("1","Sora #2",{source:"b.png"}),row("2","Fox")],"alliance_championship");
 expect(r.rows).toHaveLength(2);expect(r.duplicates).toBe(1);expect(r.conflicts.size).toBe(0);
});
it("deduplicates equal bear scores, but never selects between differing scores",()=>{
 const r=summarizeReview([row("1","Fox",{damage:4515319571}),row("1","F ox",{damage:4515319571}),row("1","Fox",{damage:1})],"bear_trap");
 expect(r.conflicts.has("1")).toBe(true);expect(r.duplicates).toBe(1);
});
it("ignores excluded rows and detects differing mission ratios",()=>{
 const a=row("1","Fox",{completed:3,total:4,points:20});
 const b=row("1","Fox",{completed:3,total:5,points:20});
 expect(summarizeReview([a,b],"alliance_mobilization").conflicts.has("1")).toBe(true);
 expect(summarizeReview([a,{...b,include:false}],"alliance_mobilization").conflicts.size).toBe(0);
});

it("merges overlapping Foundry results including zero and missing medal rank, but flags inconsistent points or role",()=>{
 const a=row("1","Old",{points:0}),b=row("1","New",{points:0,rank:25,source:"b.png"});
 const same=summarizeReview([a,b],"foundry_results");
 expect(same.rows[0].rank).toBe(25);expect(same.rows[0].points).toBe(0);expect(same.conflicts.size).toBe(0);
 expect(summarizeReview([a,{...b,points:10}],"foundry_results").conflicts.has("1")).toBe(true);
 expect(summarizeReview([row("1","Old",{role:"main"}),row("1","New",{role:"substitute"})],"foundry_registration").conflicts.has("1")).toBe(true);
});

it("flags conflicting Canyon registration roles and merges duplicates by FID",()=>{
 const a=row("1","Old",{role:"main"}),b=row("1","New",{role:"main",source:"b.png"});
 expect(summarizeReview([a,b],"canyon_registration").duplicates).toBe(1);
 expect(summarizeReview([a,{...b,role:"substitute"}],"canyon_registration").conflicts.has("1")).toBe(true);
});

it("deduplicates Canyon personal rankings and detects conflicting points or ranks",()=>{
 const a=row("1","BobMarley",{points:223633,rank:8}),b={...a,source:"next.png"};
 expect(summarizeReview([a,b],"canyon_results").duplicates).toBe(1);
 expect(summarizeReview([a,{...b,rank:9}],"canyon_results").conflicts.has("1")).toBe(true);
 expect(summarizeReview([a,{...b,points:0}],"canyon_results").conflicts.has("1")).toBe(true);
});

it("retains unreadable Canyon rank and fills internal gaps without inventing score or player",()=>{
 const rows=canyonReviewRows([{nickname:"A",rank:1,points:100,source:"a"},{nickname:"Unknown",rank:2,points:90,unreadableName:true,source:"a"},{nickname:"D",rank:4,points:50,source:"b"}]);
 expect(rows.find(r=>r.rank===2)).toMatchObject({points:90,unreadableName:true});
 expect(rows.find(r=>r.rank===3)).toMatchObject({unreadableName:true});
 expect(rows.find(r=>r.rank===3)?.points).toBeUndefined();
 expect(canyonReviewRows([...rows,{nickname:"B",rank:2,points:90,source:"b"}]).filter(r=>r.rank===2)).toHaveLength(1);
 expect(summarizeReview([row("1","A",{rank:1,points:100}),row("2","B",{rank:1,points:100})],"canyon_results").conflicts.size).toBe(2);
});


it("confirms visible suggestions only through the final import, without mutating preview or excluded rows",()=>{
 const exact=row("1","Fox"),suggested=row("2","Scou",{match:"suggested"}),excluded=row("3","Excluded",{include:false,match:"unknown"});
 const input=[exact,suggested,excluded];
 const state=reviewImportState(input,"alliance_championship");
 expect(state.ready).toBe(true);
 expect(state.suggested).toEqual([suggested]);
 expect(state.confirmedRows.map(r=>[r.fid,r.match])).toEqual([["1","exact"],["2","manual"]]);
 expect(suggested.match).toBe("suggested");
 expect(reviewImportState([...input,row("","Unknown",{match:"unknown"})],"alliance_championship").ready).toBe(false);
});
it("requires a real identity and complete row metrics even for exact matches",()=>{
 expect(reviewRowIssue(row("1","Fox"),"bear_trap")).toBe("Enter damage");
 expect(reviewRowIssue(row("1","Fox",{damage:0}),"bear_trap")).toBe("Enter damage");
 expect(reviewRowIssue(row("1","Fox",{damage:100}),"bear_trap")).toBeNull();
 expect(reviewRowIssue(row("1","Fox"),"foundry_registration")).toBe("Choose role");
 expect(reviewRowIssue(row("1","Fox",{points:0,rank:1}),"canyon_results")).toBeNull();
 expect(reviewRowIssue(row("1","Fox",{rank:1}),"canyon_results")).not.toBeNull();
 expect(reviewRowIssue(row("1","Fox",{points:0,rank:41}),"foundry_results")).not.toBeNull();
 expect(reviewRowIssue(row("1","Fox",{points:0,completed:0,total:0}),"alliance_mobilization")).toBeNull();
 expect(reviewRowIssue(row("1","Fox",{points:0,completed:1}),"alliance_mobilization")).not.toBeNull();
});
it("blocks conflicting results even if the suggested identity is confirmed at import",()=>{
 const a=row("1","Fox",{damage:100}),b=row("1","F ox",{damage:200,match:"suggested"});
 expect(reviewImportState([a,b],"bear_trap").ready).toBe(false);
 expect(reviewImportState([a,{...b,include:false}],"bear_trap").confirmedRows).toEqual([a]);
 const identical=reviewImportState([a,{...b,damage:100}],"bear_trap");
 expect(identical.ready).toBe(true);expect(identical.confirmedRows).toHaveLength(1);
});
it("allows a recognized Canyon summary alone, but not unresolved personal rows",()=>{
 expect(reviewImportState([],"canyon_results",true).ready).toBe(true);
 expect(reviewImportState([],"foundry_results",true).ready).toBe(true);
 expect(reviewImportState([],"canyon_results").ready).toBe(false);
 expect(reviewImportState([row("","Unreadable",{match:"unknown",rank:2})],"canyon_results",true).ready).toBe(false);
});

it("blocks two Foundry players at the same rank",()=>{
 expect(reviewImportState([row("1","A",{rank:1,points:100}),row("2","B",{rank:1,points:100})],"foundry_results").ready).toBe(false);
});


it("reconciles clipped overlapping rows, keeps contradictory scores and marks every missing position",()=>{
 const rows=canyonReviewRows([
  {nickname:"B",rank:2,source:"clip"},
  {nickname:"B",rank:2,points:20,source:"next"},
  {nickname:"Unknown",rank:4,points:10,unreadableName:true,source:"first"},
  {nickname:"D",rank:4,points:9,source:"second"}],5);
 expect(rows.filter(r=>r.rank===2)).toHaveLength(1);
 expect(rows.find(r=>r.rank===2)).toMatchObject({points:20,source:"next; clip"});
 expect(rows.filter(r=>r.rank===4)).toHaveLength(2);
 expect(rows.filter(r=>[1,3,5].includes(r.rank??0)).every(r=>r.unreadableName&&r.points===undefined)).toBe(true);
});

it("combines independent partial observations at one rank without inventing a zero",()=>{
 const rows=canyonReviewRows([{nickname:"A",rank:37,source:"a"},{nickname:"Unknown",rank:37,points:0,unreadableName:true,source:"b"}]);
 expect(rows).toHaveLength(1);
 expect(rows[0]).toMatchObject({nickname:"A",rank:37,points:0});
 expect(canyonReviewRows([{nickname:"A",rank:37,source:"a"}])[0].points).toBeUndefined();
});

it("keeps distinct unnamed Championship cards and requires explicit resolution",()=>{
 const a=row("","Unreadable nickname",{registrationAnchor:364,unreadableName:true,match:"unknown"});
 const b={...a,registrationAnchor:475};
 expect(previewRowKey(a,1)).not.toBe(previewRowKey(b,1));
 expect(previewRowKey(a,1)).not.toBe(previewRowKey(a,2));
 expect(reviewImportState([a,b],"alliance_championship").ready).toBe(false);
 const reviewed=reviewImportState([{...a,fid:"1",match:"manual"},{...b,fid:"1",match:"manual"}],"alliance_championship");
 expect(reviewed.ready).toBe(true);
 expect(reviewed.confirmedRows).toHaveLength(1);
 expect(reviewed.summary.duplicates).toBe(1);
});
