import {describe,expect,it} from "vitest";
import type {Player} from "./types";
import {eventOcrHome,ocrContextCandidates,previousOcrNames} from "./ocr-player-context";
const player=(fid:string,nickname:string|null,extra:Partial<Player>={}):Player=>({fid,nickname,created_at:"",updated_at:"",...extra});

describe("OCR player comparison",()=>{
 it("shows unnamed players before unrelated names, without selecting another ID",()=>{
  const roster=[player("a","Other"),player("blank-main",null),player("blank-academy","  ")];
  expect(ocrContextCandidates(roster,"","Unreadable nickname",true,false).map(p=>p.fid)).toEqual(["blank-main","blank-academy","a"]);
  expect(ocrContextCandidates(roster,"blank-main","Unreadable nickname",true,false).map(p=>p.fid)).toEqual(["blank-academy","a"]);
 });
 it("shows prior, distinct names and puts duplicate-name candidates together",()=>{
  const roster=[player("other","Alex"),player("two","Drake",{nickname_aliases:["  Champ ","drake","champ"]}),player("one","Champ")];
  expect(previousOcrNames(roster[1])).toEqual(["Champ"]);
  expect(ocrContextCandidates(roster,"","Champ",false,false).map(p=>p.fid)).toEqual(["two","one","other"]);
 });
 it("distinguishes confirmed primary, confirmed outside and unresolved event membership",()=>{
  const scope={primaryId:"main",homes:{one:"main",two:"academy",four:"main"},conflicts:new Set(["four"])};
  expect(["one","two","three","four"].map(fid=>eventOcrHome(fid,scope))).toEqual(["primary","outside","unknown","conflict"]);
  expect(eventOcrHome("one",undefined)).toBeNull();
 });
});
