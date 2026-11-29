import {expect,it} from "vitest";
import {ApiRequestError} from "./api";
import {draftSavePayload,draftValidation,saveFailureKind} from "./eventAutosave";
import type {ManualRow,ManualSession} from "./types";
const row=(fid:string,metrics:Record<string,number>={}):ManualRow=>({fid,nickname:fid,registration:"unknown",eligibility:"unknown",role:null,registered_by:null,attendance:"unknown",metrics});
const session=(rows:ManualRow[]):ManualSession=>({id:"s",session_key:"main",started_at:"2026-11-25T18:00Z",revision:3,rows,roster_complete:false,registration_complete:false,attendance_complete:false,results_complete:false});
it("never materializes untouched proposed players, preserves explicit zero and existing raw rows",()=>{
 const old=session([row("stored",{points:5}),row("old-blank")]);
 const next=session([row("stored"),row("old-blank"),row("suggested"),row("new-zero",{points:0}),row("explicit")]);
 const payload=draftSavePayload(next,old,new Set(["explicit"]),"alliance_mobilization");
 expect(payload.rows.map(r=>r.fid)).toEqual(["stored","old-blank","new-zero","explicit"]);
 expect(payload.rows[0].metrics).toEqual({});
 expect(payload.rows[2].metrics).toEqual({points:0});
 expect(payload.revision).toBe(3);
 expect(payload.results_complete).toBe(false);
});
it("invalidates stale negative evidence rather than inventing new outcomes",()=>{
 const r={...row("a"),registration:"not_registered" as const,eligibility:"confirmed" as const,attendance:"confirmed_absent" as const};
 const payload=draftSavePayload(session([r]),undefined,new Set(),"foundry");
 expect(payload.rows[0]).toMatchObject({registration:"unknown",attendance:"unknown"});
});
it("pauses autosave for invalid values without treating missing metrics as zero",()=>{
 const draft=session([row("a",{points:-1})]);
 expect(draftValidation(draftSavePayload(draft,undefined,new Set(),"alliance_mobilization"),"alliance_mobilization")).toContain("whole-number");
 expect(draftValidation({...draft,rows:[row("a",{points:0})]},"alliance_mobilization")).toBe("");
 expect(draftValidation({...draft,rows:[row("a")]},"alliance_mobilization")).toBe("");
 expect(draftValidation({...draft,foundry_details:{main_count:31}},"foundry")).toContain("main count");
});
it("distinguishes stale revisions from recoverable network and validation errors",()=>{
 expect(saveFailureKind(new ApiRequestError("Session changed; reload before saving",409))).toBe("conflict");
 expect(saveFailureKind(new ApiRequestError("Only active draft events can be edited",409))).toBe("conflict");
 expect(saveFailureKind(new ApiRequestError("Session not found",404))).toBe("conflict");
 expect(saveFailureKind(new ApiRequestError("Reviewed registration counts must match",409))).toBe("error");
 expect(saveFailureKind(new ApiRequestError("Network unavailable",503))).toBe("error");
});

it("preserves outside-roster unknown rows during a saved complete championship correction",()=>{
 const stored={...session([{...row("member"),eligibility:"confirmed" as const,registration:"not_registered" as const},row("outside")]),roster_complete:true,registration_complete:true};
 const payload=draftSavePayload(stored,stored,new Set(),"alliance_championship");
 expect(payload.rows[0]).toMatchObject({eligibility:"confirmed",registration:"not_registered"});
 expect(payload.rows[1]).toMatchObject({eligibility:"unknown",registration:"unknown"});
});
