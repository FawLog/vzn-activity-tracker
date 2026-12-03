import {expect,it} from "vitest";
import {foundryRegistrationPreview,registrationCountsMatch,legionEvidenceStatus,legionReview,legionCyclePreview,legionRegistrationConflicts} from "./foundryRegistration";
import type {ManualRow,ManualSession} from "./types";
const selected=(fid:string):ManualRow=>({fid,nickname:fid,registration:"registered",eligibility:"unknown",role:"main",registered_by:"unknown",attendance:"unknown",metrics:{}});
const legion=(session_key:string,fids:string[],registration_complete=true)=>({session_key,registration_complete,rows:fids.map(selected)});
it("keeps unlisted roster players unknown until both registration lists are verified, without battle results",()=>{
 const roster=["a","b","c","excused","ineligible"];
 const l1=legion("legion_1",["a"]),l2=legion("legion_2",["b"]);
 expect(foundryRegistrationPreview([l1],roster,["excused","ineligible"])).toEqual({complete:false,registered:["a"],notRegistered:[],unknown:["b","c"],excluded:["excused","ineligible"]});
 expect(foundryRegistrationPreview([l1,{...l2,registration_complete:false}],roster).notRegistered).toEqual([]);
 expect(foundryRegistrationPreview([l1,l2],roster,["excused","ineligible"])).toEqual({complete:true,registered:["a","b"],notRegistered:["c"],unknown:[],excluded:["excused","ineligible"]});
});
it("deduplicates roster and never marks players outside the reviewed roster unregistered",()=>{
 expect(foundryRegistrationPreview([legion("legion_1",["a"]),legion("legion_2",["b"])],["a","a","b","c"]).registered).toEqual(["a","b"]);
 expect(foundryRegistrationPreview([legion("legion_1",[]),legion("legion_1",[])],["c"]).unknown).toEqual(["c"]);
});

it("only offers full registration when both explicit counts match unique resolved roles",()=>{
 const rows=[selected("a"),{...selected("b"),role:"substitute" as const}];
 expect(registrationCountsMatch(rows,{main_count:1,substitute_count:1})).toBe(true);
 expect(registrationCountsMatch(rows,{main_count:1})).toBe(false);
 expect(registrationCountsMatch(rows,{main_count:2,substitute_count:1})).toBe(false);
 expect(registrationCountsMatch([...rows,rows[0]],{main_count:2,substitute_count:1})).toBe(false);
 expect(registrationCountsMatch([{...rows[0],role:null}],{main_count:1,substitute_count:0})).toBe(false);
 expect(registrationCountsMatch([rows[0]],{main_count:1,substitute_count:0})).toBe(true);
 expect(registrationCountsMatch([],{main_count:0,substitute_count:0})).toBe(true);
});
it("switches all 46 unlisted players to not registered once both legions are reviewed",()=>{
 const roster=Array.from({length:103},(_,i)=>String(i));
 const l1=legion("legion_1",roster.slice(0,40)),l2=legion("legion_2",roster.slice(40,57),false);
 expect(foundryRegistrationPreview([l1,l2],roster).unknown).toHaveLength(46);
 const complete=foundryRegistrationPreview([l1,{...l2,registration_complete:true}],roster);
 expect(complete.registered).toHaveLength(57);expect(complete.notRegistered).toHaveLength(46);expect(complete.unknown).toHaveLength(0);
});

it("allows one final attestation after both kinds of evidence are recorded, not registration alone",()=>{
 const s={rows:[{...selected("a"),metrics:{personal_points:100}},selected("b")],foundry_details:{main_count:2,substitute_count:0},registration_complete:false,results_complete:false};
 expect(legionEvidenceStatus(s)).toMatchObject({ready:true,present:1,registered:2});
 expect(legionEvidenceStatus({...s,rows:[selected("a"),selected("b")]}).ready).toBe(false);
 expect(legionEvidenceStatus({...s,foundry_details:{main_count:1,substitute_count:0}}).ready).toBe(false);
 expect(legionEvidenceStatus({...s,rows:[{...s.rows[0],registration:"unknown",role:null},s.rows[1]],foundry_details:{main_count:1,substitute_count:0}}).ready).toBe(false);
 expect(legionEvidenceStatus({...s,rows:[s.rows[0],{...selected("b"),metrics:{rank:2}}]}).ready).toBe(false);
 expect(legionEvidenceStatus(undefined).ready).toBe(false);
});


const savedLegion=(key:string,rows:ManualRow[],main:number,sub=0):ManualSession=>({id:key,session_key:key,started_at:"2026-11-25T18:00Z",revision:1,rows,roster_complete:false,registration_complete:false,attendance_complete:false,results_complete:false,foundry_details:{main_count:main,substitute_count:sub}});
it("allows only explicitly attested empty rankings with matching registration counts",()=>{
 const s=savedLegion("legion_1",[selected("a")],1);
 expect(legionReview(s)).toMatchObject({registrationReady:true,rankingReady:false,canAttestEmpty:true});
 expect(legionReview(s,true)).toMatchObject({rankingReady:true,emptyConfirmed:true});
 expect(legionReview({...s,rows:[{...selected("a"),metrics:{rank:1}}]},true)).toMatchObject({rankingReady:false,canAttestEmpty:false});
 expect(legionReview({...s,rows:[{...selected("a"),attendance:"confirmed_present"}]},true)).toMatchObject({rankingReady:false,canAttestEmpty:false});
 expect(legionReview({...s,rows:[{...selected("a"),metrics:{personal_points:0}}]},true)).toMatchObject({rankingReady:true,canAttestEmpty:false,scoreCount:1});
 expect(legionReview({...s,rows:[{...selected("a"),registration:"unknown",role:null,metrics:{personal_points:50}}]},true)).toMatchObject({rankingReady:false,canAttestEmpty:false});
 expect(legionReview({...s,rows:[{...selected("a"),metrics:{personal_points:100,rank:41}}]})).toMatchObject({rankingReady:false});
 expect(legionReview({...s,rows:[]},true).rankingReady).toBe(false);
 expect(legionReview(undefined)).toMatchObject({registrationReady:false,rankingReady:false});
});
it("distinguishes unique attendees, separate legion obligations and not registered",()=>{
 const s1=savedLegion("legion_1",[{...selected("a"),metrics:{personal_points:100}},selected("b"),{...selected("visitor"),metrics:{personal_points:500}}],3);
 const s2=savedLegion("legion_2",[selected("a"),selected("d")],2);
 const roster=["a","b","c","d","e","visitor","conflict"];
 const home={visitor:"academy"};
 const partial=legionCyclePreview([s1,s2],roster,["d"],["e"],"primary",home,false,["conflict"]);
 expect(partial.registered).toEqual(["a","b"]);expect(partial.present).toEqual(["a"]);expect(partial.noShows).toEqual([]);expect(partial.notRegistered).toEqual([]);expect(partial.unknown).toEqual(["c"]);
 const full=legionCyclePreview([s1,s2],roster,["d"],["e"],"primary",home,true,["conflict"]);
 expect(full.present).toEqual(["a"]);expect(full.noShows).toEqual([{fid:"b",session_key:"legion_1"},{fid:"a",session_key:"legion_2"}]);expect(full.notRegistered).toEqual(["c"]);
});


it("blocks complete Foundry review when the observed terminal ranking has missing positions",()=>{
 const s=savedLegion("legion_1",[{...selected("a"),metrics:{rank:1,personal_points:100}},selected("b")],2);
 const details={...s.foundry_details,foundry_report:{legion:1,own_tag:"VZN",own_name:"ValiantZenith",own_state:"4284",ranking_size:2,stats:[]}};
 expect(legionReview({...s,foundry_details:details})).toMatchObject({rankingReady:false});
 expect(legionReview({...s,foundry_details:details,rows:[s.rows[0],{...s.rows[1],metrics:{rank:2,personal_points:0}}]})).toMatchObject({rankingReady:true});
});

it("identifies each unregistered result in its own legion without changing evidence",()=>{
 const missing={...selected("missing"),registration:"unknown" as const,role:null,metrics:{personal_points:100}};
 const zero={...selected("zero"),registration:"not_registered" as const,role:null,metrics:{personal_points:0}};
 const explicit={...selected("explicit"),registration:"excused" as const,role:null,attendance:"confirmed_present" as const};
 const l1=savedLegion("legion_1",[missing,zero,explicit,selected("ok")],1);
 const l2=savedLegion("legion_2",[selected("missing")],1);
 expect(legionRegistrationConflicts([l1,l2]).map(r=>[r.sessionKey,r.fid,r.registration])).toEqual([["legion_1","missing","unknown"],["legion_1","zero","not_registered"],["legion_1","explicit","excused"]]);
 expect(missing.registration).toBe("unknown");
 expect(legionRegistrationConflicts([{...l1,rows:[{...missing,registration:"registered",role:"main"}]}])).toEqual([]);
});

it("derives omitted mail counts from a nonempty resolved list, never from an empty or conflicting list",()=>{
 const rows=[selected("a"),{...selected("b"),role:"substitute" as const}];
 expect(registrationCountsMatch(rows,{},true)).toBe(true);
 expect(registrationCountsMatch(rows,{main_count:2},true)).toBe(false);
 expect(registrationCountsMatch([],{},true)).toBe(false);
 expect(registrationCountsMatch([...rows,rows[0]],{},true)).toBe(false);
 expect(registrationCountsMatch([{...rows[0],role:null}],{},true)).toBe(false);
});
