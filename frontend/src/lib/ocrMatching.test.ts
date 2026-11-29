import { expect,it } from "vitest";
import { matchPlayer, rankedPlayers, filterOcrPlayers, rememberOcrNames, matchPlayerWithRemembered, validRememberedNames } from "./ocrMatching";
const p=(fid:string,nickname:string)=>({fid,nickname});
it("suggests whitespace and ornamental unicode variations",()=>{
 expect(matchPlayer("Bogdan_87",[p("1","Bogdan 87")])).toEqual({fid:"1",match:"suggested"});
 expect(matchPlayer("Sora # 29.07",[p("1","Sora #2 ʕ•ᴥ•ʔ"),p("2","Ultron")]).match).toBe("suggested");
 expect(rankedPlayers("Sora # 29.07",[p("2","Ultron"),p("1","Sora #2 ʕ•ᴥ•ʔ")])[0].fid).toBe("1");
 expect(matchPlayer("Emilie R",[p("1","EmilieR")])).toEqual({fid:"1",match:"suggested"});
});
it("does not guess collisions or short names",()=>{
 expect(matchPlayer("M R",[p("1","M&R"),p("2","MR")]).fid).toBe("");
 expect(matchPlayer("Fox",[p("1","Fox"),p("2","Fox")]).fid).toBe("");
 expect(matchPlayer("Ultron",[p("1","Ultron")]).match).toBe("exact");
});

it("suggests observed OCR variations without silently confirming",()=>{
 for(const [ocr,name] of [["Piro e","꧁ Piro ꧂"],["DarksideAMK","Darksideᴬᴹᴷ"],["M & R","M&R"],["CHALS","༄CHALSシ"],["Basel","Basel梦"],["Sora # 29.07","Sora #2 ʕ•ᴥ•ʔ"]]){
 expect(matchPlayer(ocr,[p("1",name),p("2","Ultron")]),ocr+" → "+name).toEqual({fid:"1",match:"suggested"});
 }
 expect(matchPlayer("Piro e",[p("1","Piro"),p("2","Pirox")]).match).toBe("unknown");
});

it("keeps competing decorated prefixes unresolved",()=>{
 expect(matchPlayer("Sora # 29.07",[p("1","Sora #2 ʕ•ᴥ•ʔ"),p("2","Sora #29")]).match).toBe("unknown");
});

it("suggests historical aliases but never silently chooses reused names",()=>{
 expect(matchPlayer("Old Name",[{fid:"1",nickname:"New Name",nickname_aliases:["Old Name"]}])).toEqual({fid:"1",match:"suggested"});
 expect(matchPlayer("Old Name",[{fid:"1",nickname:"New Name",nickname_aliases:["Old Name"]},p("2","Old Name")]).match).toBe("unknown");
});

it("searches roster by normalized name or FID and preserves the selected option",()=>{
 const players=[p("123456","Darksideᴬᴹᴷ"),p("987654","Other")];
 expect(filterOcrPlayers("darksideamk",players,"").map(p=>p.fid)).toEqual(["123456"]);
 expect(filterOcrPlayers("987",players,"123456").map(p=>p.fid)).toEqual(["123456","987654"]);
 expect(filterOcrPlayers("absent",players,"")).toEqual([]);
});
it("reuses explicitly confirmed OCR variants but refuses collisions, changed names and stale evidence",()=>{
 const players=[p("1","Basel梦"),p("2","Other")];
 const now=10000000000;
 const saved=rememberOcrNames([],[
  {nickname:"Basel ***",fid:"1",include:true,match:"manual"},
  {nickname:"Unreadable nickname · rank 1",fid:"2",include:true,match:"manual",unreadableName:true},
  {nickname:"Excluded",fid:"2",include:false,match:"suggested"},
  {nickname:"Unknown",fid:"2",include:true,match:"unknown"}
 ],players,now);
 expect(saved).toHaveLength(1);
 expect(matchPlayerWithRemembered("Basel ***",players,saved)).toEqual({fid:"1",match:"exact",remembered:true});
 expect(matchPlayerWithRemembered("Basel ***",[...players,p("3","Basel")],saved)).toEqual({fid:"",match:"unknown"});
 expect(matchPlayerWithRemembered("Basel ***",[p("1","Changed"),p("2","Other")],saved).remembered).toBeUndefined();
 expect(matchPlayerWithRemembered("Basel ***",players,[...saved,{...saved[0],fid:"2"}])).toEqual({fid:"",match:"unknown"});
 expect(validRememberedNames(saved,now+91*24*60*60*1000)).toEqual([]);
});
