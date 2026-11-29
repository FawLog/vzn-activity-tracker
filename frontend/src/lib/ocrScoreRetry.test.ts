import {expect,it} from "vitest";
import {readScoreCandidate} from "./ocrScoreRetry";
import {classifyOcrWarnings} from "./ocrWarnings";
const preview=(text:string,words:string[]= [text])=>({provider:"google_vision",text,tokens:words.map(text=>({text,vertices:[]})),warnings:[]});
it("accepts only a single explicit score; missing is never zero",()=>{
 expect(readScoreCandidate(preview("0"))).toBe(0);
 expect(readScoreCandidate(preview("12,345",["12",",","345"]))).toBe(12345);
 for(const text of ["","O","0\n0","12 34","-1","1,23","9007199254740992"])expect(readScoreCandidate(preview(text))).toBeUndefined();
 expect(readScoreCandidate(preview("0",[]))).toBeUndefined();
 expect(readScoreCandidate({...preview("0"),warnings:["incomplete"]})).toBeUndefined();
});
it("groups repeated unresolved rank warnings and moves resolved evidence to details",()=>{
 const warnings=["a: Rank 37: points unreadable; enter the visible score manually.","b: Rank 37: points unreadable; enter the visible score manually.","a: Personal results: 8 rows including 7 explicit zeros. Review all matches."];
 const row={rank:37,nickname:"Player",fid:"1",match:"exact" as const,include:true,source:"a; b"};
 const unresolved=classifyOcrWarnings(warnings,[row],"foundry_results",new Set());
 expect(unresolved.attention).toEqual(["Rank 37: points unreadable; enter the visible score manually. (a, b)"]);
 const fixed=classifyOcrWarnings(warnings,[{...row,points:0}],"foundry_results",new Set());
 expect(fixed.attention).toEqual([]);
 expect(fixed.information).toHaveLength(3);
});
