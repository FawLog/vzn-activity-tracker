import {expect,it} from "vitest";
import {readRecovery,writeRecovery,removeRecovery,recoveryMatches,RECOVERY_TTL,type DraftRecovery,type RecoveryScope} from "./draftRecovery";
import {readReviewCheckpoint,writeReviewCheckpoint,clearReviewCheckpoint,reviewEvidenceSignature,type LegionReviewDraft} from "./reviewCheckpoint";
import type {ManualEvent,ManualSession} from "./types";

function storage():Storage{
 const m=new Map<string,string>();
 return {get length(){return m.size},clear:()=>m.clear(),getItem:k=>m.get(k)??null,key:i=>[...m.keys()][i]??null,removeItem:k=>{m.delete(k)},setItem:(k,v)=>{m.set(k,v)}};
}
const scope:RecoveryScope={groupId:"g",eventId:"e",eventType:"foundry",allianceId:"a",occurredOn:"2026-11-29"};
const session:ManualSession={id:"s",session_key:"legion_1",started_at:"2026-11-29T18:00:00Z",revision:4,roster_complete:false,registration_complete:false,attendance_complete:false,results_complete:false,rows:[{fid:"p",nickname:"Player",eligibility:"unknown",registration:"registered",role:"main",registered_by:null,attendance:"unknown",metrics:{personal_points:0}}]};
const event:ManualEvent={event_id:"e",event_type:"foundry",status:"draft",sessions:[session]};
const copy:DraftRecovery={version:1,scope,savedAt:10000,session,dirty:true,explicit:["p"],paste:"Unknown\t12",pasteKind:"metrics",stage:"results"};
it("recovers explicit zero and unfinished text only within the correct event and tab scope",()=>{
 const s=storage();
 expect(writeRecovery(copy,s)).toBe(true);
 expect(readRecovery(scope,10001,s)).toEqual(copy);
 expect(readRecovery({...scope,groupId:"other"},10001,s)).toBeNull();
 expect(readRecovery({...scope,eventId:"other"},10001,s)).toBeNull();
 expect(recoveryMatches(copy,scope,event)).toBe(true);
 expect(recoveryMatches(copy,{...scope,occurredOn:"2026-11-30"},event)).toBe(false);
 expect(recoveryMatches(copy,scope,{...event,status:"published"})).toBe(false);
 expect(recoveryMatches(copy,scope,{...event,sessions:[{...session,revision:5}]})).toBe(false);
 expect(recoveryMatches(copy,scope,{...event,sessions:[{...session,host_alliance_id:"other"}]})).toBe(false);
 expect(recoveryMatches(copy,scope,{...event,sessions:[]})).toBe(false);
 expect(removeRecovery(scope,s)).toBe(true);
 expect(readRecovery(scope,10001,s)).toBeNull();
});
it("expires recovery and refuses malformed or oversized data and storage failures",()=>{
 const s=storage();
 expect(writeRecovery(copy,s)).toBe(true);
 expect(readRecovery(scope,copy.savedAt+RECOVERY_TTL+1,s)).toBeNull();
 expect(s.length).toBe(0);
 expect(writeRecovery({...copy,paste:"x".repeat(600000)},s)).toBe(false);
 expect(writeRecovery({...copy,session:{...session,rows:[session.rows[0],session.rows[0]]}},s)).toBe(false);
 expect(writeRecovery(copy,{...s,setItem(){throw Error("quota")}})).toBe(false);
 expect(readRecovery(scope,10001,{...s,getItem(){throw Error("blocked")}})).toBeNull();
});
it("checkpoints publication decisions separately and detects any session or calendar revision change",()=>{
 const s=storage(),value:LegionReviewDraft={mode:"complete",roster:["p"],excused:[],noDuty:[],emptyRankings:{s:4}};
 const signature=reviewEvidenceSignature(event);
 const saved={version:1 as const,savedAt:10000,signature,value};
 expect(writeReviewCheckpoint("scope","legions",saved,s)).toBe(true);
 expect(readReviewCheckpoint("scope","legions",10001,s)).toEqual(saved);
 expect(readReviewCheckpoint("other","legions",10001,s)).toBeNull();
 expect(readReviewCheckpoint("scope","bear",10001,s)).toBeNull();
 expect(reviewEvidenceSignature({...event,sessions:[{...session,revision:5}]})).not.toBe(signature);
 expect(reviewEvidenceSignature({...event,historical_conflicts:["p"]})).not.toBe(signature);
 const plan={slots:[],expected_keys:["trap_1","trap_2"],missing_forecasts:[],revisions:{slot:1}};
 expect(reviewEvidenceSignature({...event,bear_plan:plan})).not.toBe(reviewEvidenceSignature({...event,bear_plan:{...plan,revisions:{slot:2}}}));
 expect(clearReviewCheckpoint("scope","legions",s)).toBe(true);
 expect(readReviewCheckpoint("scope","legions",10001,s)).toBeNull();
});
