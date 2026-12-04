import { describe,it,expect } from "vitest";
import { parseScreenshot } from "./ocrParser";
import {canyonReviewRows,summarizeReview} from "./ocrReview";
import {mergeFoundryReports} from "./foundryReport";
import type { OcrPreview } from "./api";
function fixture(words:[string,number,number,number][]):OcrPreview {
 return {provider:"google_vision",text:"",warnings:[],tokens:words.map(([text,x,y,w])=>({text,vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]}))};
}
describe("screenshot layouts",()=>{
 it("reads Bear scores above 32-bit range and ignores zero self row",()=>{
  const preview=fixture([["Trap 1 Damage Rewards",185,310,340],["Ranking",110,462,90],["Damage Points",296,462,160],["[VZN]NOVA EBRU",266,528,220],["Damage Points:4,515,319,571",266,570,350],["[VZN]Ultron",266,928,160],["Damage Points:3,540,340,242",266,970,350],["Unran",70,1198,60],["ked",80,1220,40],["[VZN]Piro",266,1198,170],["Damage Points:0",266,1240,180]]);
  expect(parseScreenshot(preview,"bear_trap","trap_1","bear").rows).toEqual([{nickname:"NOVA EBRU",damage:4515319571,source:"bear"},{nickname:"Ultron",damage:3540340242,source:"bear"}]);
  expect(parseScreenshot(preview,"bear_trap","trap_2","bear").rows).toEqual([]);
 });
 it("reads championship names, ignores rank and numeric value, rejects clipped rows",()=>{
  const preview=fixture([["Registered: 89/60",238,552,240],["Léo2025",132,618,100],["4,886",490,640,70],["R3",132,660,30],["KaraCentauri",132,730,150],["3,791",490,750,70],["R3",132,772,30],["Clipped name",132,840,140]]);
  expect(parseScreenshot(preview,"alliance_championship","main","champ").rows).toMatchObject([{nickname:"Léo2025",source:"champ"},{nickname:"KaraCentauri",source:"champ"}]);
 });
});

 it("reads Russian registration header and rank",()=>{
 const preview=fixture([["Зарегистрировано: 89/60",238,552,240],["Léo2025",132,618,100],["4 886",490,640,70],["Р3",132,660,30]]);
 expect(parseScreenshot(preview,"alliance_championship","main","ru").rows).toMatchObject([{nickname:"Léo2025",source:"ru"}]);
 });
 it("reads ordinary mobilization row with Russian missions label",()=>{
 const preview=fixture([["Рейтинг",68,840,100],["Личные очки",470,840,170],["[VZN]NOVA EBRU",262,900,200],["11 353",565,920,70],["Задания: 23/23",262,940,170]]);
 expect(parseScreenshot(preview,"alliance_mobilization","main","ru").rows).toEqual([{nickname:"NOVA EBRU",completed:23,total:23,points:11353,source:"ru"}]);
 });

 it("reads all eleven championship rows from reconstructed IMG_9215 geometry, including offset Piro",()=>{
 const names=["相忘於江湖","Mehmetylmzs","Piro","TENRİKENosm","CHAPO INFINITY X","BaRda AzReal","Zackeri Ma'at","Saint Erken","DarksideAMK","watermelon","Harissa"];
 const scores=["4,252","4,210","4,056","4,040","3,999","3,933","3,909","3,798","3,797","3,756","3,724"];
 const words:[string,number,number,number][]=[];
 names.forEach((name,i)=>{const y=222+i*111;words.push([name,i===2?171:132,y,Math.max(40,name.length*10)],[scores[i],490,y+22,68],[i===2||i===4||i===6?"R4":"R3",132,y+43,30]);if(i===2)words.push(["e",224,y-9,9]);});
 const parsed=parseScreenshot(fixture(words),"alliance_championship","main","IMG_9215");
 expect(parsed.rows.map(r=>r.nickname)).toEqual(names.map(n=>n==="Piro"?"Piro e":n));
 expect(parsed.warnings).toContain("Registration rows: 11 of 11 detected rank anchors; verify against the screenshot.");
 });
 it("preserves an unnamed Championship card without borrowing the neighbouring nickname",()=>{
 const parsed=parseScreenshot(fixture([["Player A",132,200,75],["4,200",490,222,65],["R3",132,243,30],["R4",132,354,30],["4,000",490,333,65],["R2",132,465,30]]),"alliance_championship","main","page");
 expect(parsed.rows.map(r=>r.nickname)).toEqual(["Player A","Unreadable nickname"]);
 expect(parsed.rows[1]).toMatchObject({unreadableName:true,registrationAnchor:364,avatarRegion:{source:"page",x:17,y:283,size:109}});
 expect(parsed.warnings).toContain("Incomplete or ambiguous registration row near y=475");
 expect(parsed.rows[1].points).toBeUndefined();
 });
 it("accepts split rank, split punctuation, and missing right-hand numbers without creating scores",()=>{
 const preview=fixture([["Sample A",132,200,80],["3.395",490,222,60],["R",132,243,12],["3",147,243,12],["Sample B",132,311,80],["R4",132,354,30],["Sample C",132,422,80],["3",490,444,14],[",",505,444,5],["209",512,444,45],["R3",132,465,30]]);
 const parsed=parseScreenshot(preview,"alliance_championship","main","page");
 expect(parsed.rows.map(r=>r.nickname)).toEqual(["Sample A","Sample B","Sample C"]);
 expect(parsed.rows.every(r=>r.points===undefined&&r.avatarRegion?.source==="page")).toBe(true);
 });
 it("keeps a repeated rank lane and ignores a detached rank-like artifact in an avatar",()=>{
 const preview=fixture([["Sample A",132,200,80],["4,200",490,222,65],["R3",132,243,30],["R5",42,280,30],["Sample B",132,311,80],["4,100",490,333,65],["R4",132,354,30],["Sample C",132,422,80],["4,000",490,444,65],["R3",132,465,30]]);
 expect(parseScreenshot(preview,"alliance_championship","main","page").rows.map(r=>r.nickname)).toEqual(["Sample A","Sample B","Sample C"]);
 });


it("reads both Trap 2 pages reconstructed from IMG_9241 and IMG_9242 despite intervening avatar OCR",()=>{
 const names=["Léo2025","watermelon","CHAPO INFINITY X","乂 T KsA 乂","Lord NFSIEBEN","Ziggy","FALCON","송하민","KIRIKOU","EvlShrine"];
 const scores=["1,722,932,279","1,439,690,691","1,266,109,431","1,225,290,455","1,193,698,822","957,615,012","826,113,813","542,642,275","105,882,063","102,971,137"];
 for(let page=0;page<2;page++){
   const words:[string,number,number,number][]=[["Trap 2 Damage Rewards",185,310,340],["Ranking",110,462,90],["Damage Points",296,462,160]];
   for(let i=0;i<5;i++){
     const index=page*5+i,y=528+i*133;
     words.push([String(index+1),85,y+14,24],["[",266,y,8],["VZN",275,y,37],["]",313,y,8],[names[index],323,y,Math.min(270,names[index].length*11)],
       ["avatar",175,y+30,65],["Damage",266,y+42,85],["Points",354,y+42,60],[":",415,y+42,5],[scores[index],422,y+42,195]);
   }
   words.push(["Unran",70,1198,60],["ked",80,1220,40],["[VZN]Piro",266,1198,170],["Damage Points:0",266,1240,180]);
   const parsed=parseScreenshot(fixture(words),"bear_trap","trap_2","page"+page);
   expect(parsed.rows).toEqual(names.slice(page*5,page*5+5).map((nickname,i)=>({nickname,damage:Number(scores[page*5+i].replaceAll(",","")),source:"page"+page})));
   expect(parsed.warnings).toContain("Bear damage rows: 5 of 5 detected non-zero damage anchors; verify against the screenshot.");
 }
});
it("never borrows the preceding Bear nickname when a later row is missing",()=>{
 const parsed=parseScreenshot(fixture([["Trap 2 Damage Rewards",185,310,340],["Ranking",110,462,90],["Damage Points",296,462,160],["[VZN]Alice",266,528,140],["Damage Points:100",266,570,240],["7",85,650,24],["Damage Points:200",266,703,240]]),"bear_trap","trap_2","partial");
 expect(parsed.rows).toMatchObject([{nickname:"Alice",damage:100,source:"partial"},{nickname:"Unreadable nickname",unreadableName:true,damage:200,source:"partial",bearDamageAnchor:713}]);
 expect(parsed.warnings.some(w=>w.includes("Cannot associate damage"))).toBe(true);
});


it("reads main/substitute sections and counts without treating right-hand power as points",()=>{
 const parsed=parseScreenshot(fixture([["Combatants: 1/30",250,200,250],["Alpha",155,270,100],["1,899",570,290,80],["R4",155,310,30],["Substitutes: 1/10",250,390,250],["Beta",155,450,100],["2,890",570,470,80],["R0",155,490,30]]),"foundry_registration","legion_2","registration");
 expect(parsed.foundry).toEqual({main_count:1,substitute_count:1});
 expect(parsed.rows).toEqual([{nickname:"Alpha",role:"main",source:"registration"},{nickname:"Beta",role:"substitute",source:"registration"}]);
});
it("keeps cropped registration role unresolved and rejects wrong legion",()=>{
 const words:[string,number,number,number][]=[["Alpha",155,270,100],["1,899",570,290,80],["R4",155,310,30]];
 expect(parseScreenshot(fixture(words),"foundry_registration","legion_2","crop").rows).toEqual([{nickname:"Alpha",source:"crop"}]);
 expect(parseScreenshot(fixture([["Legion 1",100,80,100],...words]),"foundry_registration","legion_2","wrong").rows).toEqual([]);
});
it("reads explicit zero and personal score, excluding tally MVP and supporting medals without text",()=>{
 const words:[string,number,number,number][]=[["Legion Tally",280,100,200],["MVP",210,155,50],["Not a personal result",305,150,230],["72,818",305,190,90],["Personal Arsenal Points",220,270,310],["Alpha",306,340,100],["1,306,727",306,390,130],["2",80,520,20],["Beta",306,500,100],["678,058",306,550,100],["3",80,680,20],["Gamma",306,660,100],["0",306,710,20]];
 // Fixture font height is 20 px, with numeric rank offset from the nickname.
 const parsed=parseScreenshot(fixture(words),"foundry_results","legion_2","results");
 expect(parsed.rows.map(r=>[r.nickname,r.points])).toEqual([["Alpha",1306727],["Beta",678058],["Gamma",0]]);
 expect(parseScreenshot(fixture(words.slice(0,4)),"foundry_results","legion_2","tally").rows).toEqual([]);
});
it("reads a reviewed team summary without creating player results",()=>{
 const parsed=parseScreenshot(fixture([["Legion 2",60,80,100],["DEFEAT!",340,150,145],["#4284",170,190,65],["#4271",570,190,65],["[AAA]Alpha",100,230,200],["[BBB]Beta",500,230,180],["254,292",180,280,100],["263,311",575,280,100],["Legion Tally",300,340,180]]),"foundry_results","legion_2","summary");
 expect(parsed.rows).toEqual([]);
 expect(parsed.foundry).toMatchObject({outcome:"defeat",own_score:254292,opponent_score:263311,opponent_tag:"BBB",opponent_name:"Beta",opponent_state:"4271",foundry_report:{legion:2,own_tag:"AAA",own_name:"Alpha",own_state:"4284",stats:[]}});
});


// Reconstructed from the officer's in-game dialog screenshots, not live Vision output.
const combatantHeader=(legion=1,main=30,subs=10):[string,number,number,number][]=>[
 ["Legion",246,358,100],[String(legion),350,358,18],["Combatants",376,358,200],
 ["Join",235,468,49],["Substitute",551,468,126],
 [String(main),201,505,30],["/",232,505,9],["30",242,505,30],
 [String(subs)+"/10",562,505,70],["Troop",69,580,67],["Power",141,580,69],["45,296",519,580,92]
];
const combatantFooter:[string,number,number,number]=["Participants only",333,1204,234];
it("reads mixed Join and Substitute rows from the new Legion 1 screenshot, ignoring vote, rank and power",()=>{
 const words:[string,number,number,number][]=[...combatantHeader(),["1,891",222,630,65],
 ["Harissa",187,729,103],["1,866",222,773,65],["Join",701,749,51],
 ["FTAO0Y",187,879,126],["1,747",222,923,65],["Voted",678,849,61],["Substitute",628,899,124],
 ["M&R",187,1028,65],["1,723",222,1072,65],["Join",701,1048,51],
 ["R3",75,1131,28],["Rank 3",146,1131,80],["16/82",629,1131,67],combatantFooter];
 const parsed=parseScreenshot(fixture(words),"foundry_registration","legion_1","dialog");
 expect(parsed.foundry).toEqual({main_count:30,substitute_count:10});
 expect(parsed.rows).toEqual([{nickname:"Harissa",role:"main",source:"dialog"},{nickname:"FTAO0Y",role:"substitute",source:"dialog"},{nickname:"M&R",role:"main",source:"dialog"}]);
 expect(parseScreenshot(fixture(words),"foundry_registration","legion_2","wrong").rows).toEqual([]);
 expect(parseScreenshot(fixture(words),"foundry_results","legion_1","wrong-stage").rows).toEqual([]);
});
it("recognizes zero substitutes, split nickname tokens and non-Latin names; skips a clipped row",()=>{
 const words:[string,number,number,number][]=[...combatantHeader(2,18,0),
 ["Join",701,646,51],["1,999",222,669,65],
 ["Melon",187,729,70],["doggo",261,729,65],["1,409",222,771,65],["Join",701,749,51],
 ["北極熊",187,879,94],["1,596",222,921,65],["Join",701,899,51],
 ["Voted",677,1030,61],["Join",701,1050,51],combatantFooter];
 const parsed=parseScreenshot(fixture(words),"foundry_registration","legion_2","dialog");
 expect(parsed.foundry).toEqual({main_count:18,substitute_count:0});
 expect(parsed.rows).toEqual([{nickname:"Melon doggo",role:"main",source:"dialog"},{nickname:"北極熊",role:"main",source:"dialog"}]);
 expect(parsed.warnings.some(w=>w.includes("missing or ambiguous nickname"))).toBe(true);
});
it("requires a verifiable legion and complete dialog bounds rather than guessing a mail layout",()=>{
 const words:[string,number,number,number][]=[...combatantHeader(),["Harissa",187,729,103],["1,866",222,773,65],["Join",701,749,51],combatantFooter];
 expect(parseScreenshot(fixture(words.slice(3)),"foundry_registration","legion_1","no-title").rows).toEqual([]);
 expect(parseScreenshot(fixture(words.slice(0,-1)),"foundry_registration","legion_1","no-footer").rows).toEqual([]);
});


it("does not discard a combatant when troop power is missing or ambiguous",()=>{
 const words:[string,number,number,number][]=[...combatantHeader(),
 ["DrunnaNyx",187,729,120],["Join",701,749,51],
 ["Piro",187,879,65],["2,064",222,923,65],["99",330,923,25],["Join",701,899,51],
 ["Alex777",187,1028,100],["Substitute",628,1048,124],combatantFooter];
 const parsed=parseScreenshot(fixture(words),"foundry_registration","legion_1","optional-power");
 expect(parsed.rows).toEqual([{nickname:"DrunnaNyx",role:"main",source:"optional-power"},{nickname:"Piro",role:"main",source:"optional-power"},{nickname:"Alex777",role:"substitute",source:"optional-power"}]);
});
it("never borrows a neighbouring nickname or accepts avatar text for a clipped role-only card",()=>{
 const words:[string,number,number,number][]=[...combatantHeader(),
 ["Avatar",75,627,65],["Join",701,646,51],
 ["Harissa",187,729,103],["Join",701,749,51],
 ["Substitute",628,899,124],combatantFooter];
 expect(parseScreenshot(fixture(words),"foundry_registration","legion_1","clipped").rows).toEqual([{nickname:"Harissa",role:"main",source:"clipped"}]);
});

// Reconstructed Canyon layout, not live Vision output.
it("reads Canyon combatants with Power header and mixed roles",()=>{
 const words:[string,number,number,number][]=[...combatantHeader().filter(w=>w[0]!=="Troop"),["Legion Commander",70,400,140],["Vega",340,420,70],["Harissa",187,729,103],["175,007,327",222,773,120],["Join",701,749,51],["Reaper Hound",187,879,150],["Voted",678,849,61],["Substitute",628,899,124],combatantFooter];
 const parsed=parseScreenshot(fixture(words),"canyon_registration","legion_1","dialog");
 expect(parsed.foundry).toEqual({main_count:30,substitute_count:10});
 expect(parsed.rows).toEqual([{nickname:"Harissa",role:"main",source:"dialog"},{nickname:"Reaper Hound",role:"substitute",source:"dialog"}]);
 expect(parseScreenshot(fixture(words),"canyon_registration","legion_2","wrong").rows).toEqual([]);
});
it("reads compact power in Canyon mail and rejects a different event",()=>{
 const words:[string,number,number,number][]=[["Canyon Clash",100,80,150],["Legion 1",100,110,100],["Combatants: 30/30",250,200,250],["DrunnaNyx",155,270,120],["229.9M",570,290,80],["R5",155,310,30]];
 expect(parseScreenshot(fixture(words),"canyon_registration","legion_1","mail").rows).toEqual([{nickname:"DrunnaNyx",role:"main",source:"mail"}]);
 expect(parseScreenshot(fixture(words),"foundry_registration","legion_1","wrong").rows).toEqual([]);
});

it("reads Canyon personal ranking from header and scroll overlap, not the team report",()=>{
 const top=fixture([["Personal Point Ranking",240,240,350],["VisibleFox_205",304,335,220],["711,167",304,380,100],["CHAPO INFINITY乂",304,470,220],["528,168",304,515,100],["Melon doggo",304,605,190],["374,070",304,650,100],["4",90,770,20],["watermelon",304,745,160],["372,626",304,790,100],["8",90,1300,20],["BobMarley",304,1275,150],["223,633",304,1320,100]]);
 const bottom=fixture([["238,281",304,230,100],["8",90,345,20],["BobMarley",304,320,150],["223,633",304,365,100],["9",90,480,20],["CatMight兰",304,455,150],["218,320",304,500,100],["16",90,1440,20],["相忘於江湖",304,1415,150],["21,212",304,1460,100],["Expires at 2027-01-27 17:59:59",220,1580,400]]);
 expect(parseScreenshot(top,"canyon_results","legion_2","top").rows.map(r=>[r.nickname,r.points])).toEqual([["VisibleFox_205",711167],["CHAPO INFINITY乂",528168],["Melon doggo",374070],["watermelon",372626],["BobMarley",223633]]);
 expect(parseScreenshot(bottom,"canyon_results","legion_2","bottom").rows.map(r=>[r.nickname,r.points,r.rank])).toEqual([["BobMarley",223633,8],["CatMight兰",218320,9],["相忘於江湖",21212,16]]);
});
it("reads three Canyon teams from report header, not opponent legion identity",()=>{
 const words:[string,number,number,number][]=[["2026-11-28 17:59:59",522,250,275],["Congratulations, [Legion 2] of your alliance ranked No. 2",58,460,700],["in [Canyon Clash]!",58,500,300],
 ["#4276",115,760,85],["#4284",374,760,85],["#4190",633,760,85],
 ["Legion 1",112,800,90],["Legion 2",370,800,90],["Legion 1",630,800,90],
 ["[MAD]ManifestDestiny",46,843,224],["[VZN]ValiantZenith",305,843,220],["[SMT]술맛탱",566,843,210],
 ["686,310",115,895,112],["503,020",374,895,112],["319,403",633,895,112],
 ["Stats",240,980,60],["MVP",630,980,50],["Total Fuel Used: 33.8M",44,1040,280],["CHAPO INFINITY乂:",555,1035,206],["3.9M",630,1070,65],
 ["Enemy Squads Defeated: 426",44,1120,350],["watermelon: 64",575,1120,170],["Total Retreats: 30",44,1450,220],["Ventura: 6",620,1450,120]];
 const parsed=parseScreenshot(fixture(words),"canyon_results","legion_2","summary");
 expect(parsed.rows).toEqual([]);
 expect(parsed.foundry?.canyon_summary?.teams.map(t=>[t.tag,t.score,t.rank])).toEqual([["MAD",686310,1],["VZN",503020,2],["SMT",319403,3]]);
 expect(parsed.foundry?.canyon_summary?.rank).toBe(2);
 expect(parsed.foundry?.canyon_summary?.stats).toContainEqual({label:"Enemy Squads Defeated",value:"426",mvp:"watermelon",mvp_value:"64"});
 expect(parseScreenshot(fixture(words),"canyon_results","legion_1","wrong").foundry).toBeUndefined();
});

it("retains all 30 Canyon ranks from the Legion 1 report, including invisible and decorated names",()=>{
 const names=["Lethe Aurora","","NOVA EBRU","Ultron","༺ Piro ༻","BaRda AzReal","thermodynamique","Kalin","M&R","KIRIKOU","MehmetyImzs","Nastyaa","Queeny","Harissa","Aya_luna","༺WaxeyzN༻","Bagel","MBG","Saint_Erken","MR Funtistic","ZackeriNeutron","༺ Vega ༻ Kata","Night King","REHAM","Nima","DrunnaNyx","༒CHALSシ","Fairy","DAYI","Callum"];
 const points=[729573,586282,568178,378107,364506,355893,321484,303214,288585,250761,250386,232800,222558,201423,184437,177572,177428,174125,173347,147351,144791,122794,122689,114561,103662,97257,63338,35299,35056,26509];
 const parsed=Array.from({length:3},(_,page)=>{
  const words:[string,number,number,number][]=[["Mail",110,140,80],["Delete",410,1690,85]];
  if(page===0)words.push(["Personal Point Ranking",255,243,350]);
  for(let j=0;j<10;j++){
   const i=page*10+j,rank=i+1,y=(page===0?325:265)+j*136;
   if(rank>3)words.push([String(rank),90,y+20,24]);
   if(names[i])words.push([names[i],rank===5||rank===22||rank===27?272:304,y,Math.max(80,names[i].length*14)]);
   words.push([points[i].toLocaleString("en-US"),304,y+45,105]);
  }
  return parseScreenshot(fixture(words),"canyon_results","legion_1","page"+page);
 });
 const rows=parsed.flatMap(p=>p.rows);
 expect(rows.map(r=>r.rank)).toEqual(Array.from({length:30},(_,i)=>i+1));
 expect(rows.map(r=>r.points)).toEqual(points);
 expect(rows[1]).toMatchObject({rank:2,points:586282,unreadableName:true});
 expect(rows[4].nickname).toContain("Piro");
 expect(rows[19].nickname).toBe("MR Funtistic");
 expect(rows[21].nickname).toContain("Vega");
 expect(rows[26].nickname).toContain("CHALS");
});
it("reads wrapped Canyon team names and fragmented comma scores with icon digits",()=>{
 const words:[string,number,number,number][]=[["2026-11-28 22:59:59",522,250,275],["Congratulations, [Legion 1] of your alliance ranked No. 2",58,460,700],["in [Canyon Clash]!",58,500,300],
 ["#4231",115,760,85],["#4284",374,760,85],["#4269",633,760,85],
 ["Legion 1",112,800,90],["Legion 1",370,800,90],["Legion 1",630,800,90],
 ["[DON]DominiOnNati",46,843,224],["ons",140,872,40],["[VZN]ValiantZenith",305,860,220],["[GAM]GrimAndMerc",566,843,210],["iless",650,872,50],
 ["7",76,900,15],["576",115,900,45],[",",163,900,7],["430",180,901,45],
 ["531,763",374,901,112],["408,",633,902,58],["137",701,902,43],
 ["Stats",240,980,60],["MVP",630,980,50],["Total Fuel Used: 53.3M",44,1040,280],["MehmetyImzs: 3.0M",555,1040,206]];
 const parsed=parseScreenshot(fixture(words),"canyon_results","legion_1","summary");
 expect(parsed.foundry?.canyon_summary?.teams.map(t=>[t.tag,t.score])).toEqual([["DON",576430],["VZN",531763],["GAM",408137]]);
 expect(parsed.foundry?.canyon_summary?.rank).toBe(2);
});


// Reconstructed text boxes from IMG_9453–IMG_9460 (29 Nov 2026).
// These are deterministic geometry fixtures, not a live Google Vision response.
it("reads the complete eight-image Foundry report, all 40 positions, tally and nine zero scores",()=>{
 const names=["","Lethe Aurora","NOVA EBRU","Ultron","Darksideᴬᴹᴷ","DrunnaNyx","༺Waxeyᶻᴺ༻","♜『T KsA』♜","༺ Piro ༻","Aya_luna","ZackeriNeutron","Bagel","M&R","Harissa","Eslam","Ventura","DraC Void","Essam123","Nastyaa","Kalin","Night King","Saint_Erken","Reaper Hound","Nima","Callum","KIRIKOU","Queeny","REHAM","LadyShinê","InvBlue","MBG","MehmetyImzs","DAYI","Basel梦","#4282Ghost","FALCON","BaRda AzReal","Alex777","ABU MOHAMAD","FTAOOY"];
 const points=[3082530,1579605,1159748,806895,533598,405777,394358,394093,389794,372893,350122,304647,302904,299637,289680,262358,248499,245843,214158,205836,201323,196305,157676,140816,117160,115572,102886,91574,84408,73326,23155,0,0,0,0,0,0,0,0,0];
 const chrome:[string,number,number,number][]=[["Mail",110,140,80],["Delete",410,1690,85]];
 const banner:[string,number,number,number][]=[...chrome,["2026-11-29 23:00:01",522,250,275],["Congratulations! Your alliance [Legion 1] prevailed in the",58,462,700],["[Foundry Battle] against your enemy",58,502,600],["VICTORY!",328,693,180],["#4284",170,749,100],["#4170",568,749,100],["[VZN]ValiantZenith",64,786,280],["[JTF]Tensura",528,786,180],["310,246",185,832,110],["210,652",582,832,110],["Rewards",352,913,140],["100",312,1000,60],["6",365,1090,20],["2,800",150,1090,75],["4",695,1090,20],["10",140,1170,35],["Legion Tally",330,1505,180]];
 const tally:[string,number,number,number][]=[...chrome,["Legion Tally",330,296,180],["Imperial Foundry Control Duration",207,404,510],["00:02:00",207,451,160],["Control Rewards",207,578,250],["173,974",246,626,135],["Callum",414,714,110],["MVP",272,734,50],["66,120",446,752,105],["Gathering Rewards",207,847,270],["87,796",246,895,120],["Nastyaa",414,985,125],["MVP",272,1006,50],["16,808",446,1025,105],["Loot Rewards",207,1112,190],["48,476",246,1160,120],["KIRIKOU",424,1250,130],["MVP",280,1272,50],["7,605",458,1290,100],["KO Rewards",207,1380,180],["12,300,880",246,1428,185],["MVP",244,1536,50],["3,061,640",420,1554,165]];
 const ranges=[[1,7],[8,15],[16,23],[24,31],[32,39],[33,40]];
 const rankingPages=ranges.map(([from,to],page)=>{
  const words:[string,number,number,number][]=[...chrome];
  if(page===0)words.push(["Sieges by Mercenaries",207,290,320],["1",207,340,20],["Personal Arsenal Points",250,470,340]);
  if(page===5)words.push(["Expires at 2027-01-28 23:00:01",195,1590,400]);
  for(let rank=from;rank<=to;rank++){
   const y=(page===0?565:255)+(rank-from)*166;
   // Podium numerals are not available in this fixture. Rank 4 anchors them.
   if(rank>3)words.push([String(rank),80,y+20,28]);
   if(names[rank-1])words.push([names[rank-1],rank===7||rank===8?285:306,y,Math.max(80,names[rank-1].length*13)]);
   words.push([points[rank-1].toLocaleString("en-US"),306,y+45,Math.max(18,points[rank-1].toLocaleString("en-US").length*15)]);
  }
  return words;
 });
 const pages=[banner,tally,...rankingPages].map((words,i)=>parseScreenshot(fixture(words),"foundry_results","legion_1","IMG_"+(9453+i)));
 expect(pages.every(p=>p.rows.length||p.foundry?.foundry_report)).toBe(true);
 expect(pages[0].foundry).toMatchObject({outcome:"victory",own_score:310246,opponent_score:210652,opponent_state:"4170",opponent_tag:"JTF",opponent_name:"Tensura"});
 expect(pages[7].rankingEnd).toBe(40);
 const combined=mergeFoundryReports(pages.flatMap(p=>p.foundry?.foundry_report?[p.foundry.foundry_report]:[]));
 expect(combined.conflicts).toEqual([]);
 expect(combined.report).toMatchObject({legion:1,own_tag:"VZN",own_name:"ValiantZenith",own_state:"4284",reported_at:"2026-11-29T23:00:01",stats:[
  {label:"Imperial Foundry Control Duration",value:"00:02:00"},
  {label:"Control Rewards",value:"173974",mvp:"Callum",mvp_value:66120},
  {label:"Gathering Rewards",value:"87796",mvp:"Nastyaa",mvp_value:16808},
  {label:"Loot Rewards",value:"48476",mvp:"KIRIKOU",mvp_value:7605},
  {label:"KO Rewards",value:"12300880",mvp_value:3061640},
  {label:"Sieges by Mercenaries",value:"1"}]});
 expect(combined.report?.stats.find(s=>s.label==="KO Rewards")?.mvp).toBeUndefined();
 const rows=canyonReviewRows(pages.flatMap(p=>p.rows),40);
 const top=rows.find(r=>r.rank===1);
 expect(top).toMatchObject({rank:1,points:3082530,unreadableName:true});
 const unique=summarizeReview(rows.map(r=>({...r,fid:String(r.rank),match:"manual" as const,include:true})),"foundry_results");
 expect(unique.conflicts.size).toBe(0);
 expect(unique.rows.sort((a,b)=>a.rank!-b.rank!).map(r=>r.rank)).toEqual(Array.from({length:40},(_,i)=>i+1));
 expect(unique.rows.map(r=>r.points)).toEqual(points);
 expect(unique.rows.filter(r=>r.points===0)).toHaveLength(9);
 expect(unique.duplicates).toBe(7);
 expect(parseScreenshot(fixture(banner),"foundry_results","legion_2","wrong").foundry).toBeUndefined();
 expect(parseScreenshot(fixture(banner),"canyon_results","legion_1","wrong").rows).toEqual([]);
});


it("reads offset MVP names inside their own tally card without borrowing from a neighboring card",()=>{
 const preview=fixture([
  ["Legion Tally",330,100,180],
  ["Control Rewards",207,200,250],["173,974",246,245,135],
  ["Player",414,332,70],["One",491,332,50],["MVP",272,364,50],["66,120",446,385,105],
  ["Gathering Rewards",207,468,270],["87,796",246,515,120],
  ["MVP",272,618,50],["16,808",446,640,105],
  ["Loot Rewards",207,735,190],["48,476",246,780,120],
  ["Another",414,864,105],["MVP",272,886,50],["7,605",446,906,100],
  ["Delete",410,1100,85]]);
 const parsed=parseScreenshot(preview,"foundry_results","legion_1","offset");
 expect(parsed.rows).toEqual([]);
 expect(parsed.foundry?.foundry_report?.stats).toEqual([
  {label:"Control Rewards",value:"173974",mvp:"Player One",mvp_value:66120},
  {label:"Gathering Rewards",value:"87796",mvp_value:16808},
  {label:"Loot Rewards",value:"48476",mvp:"Another",mvp_value:7605}]);
});


it("rejects avatar-frame digits on a scrolled ranking and binds offset zero to its row",()=>{
 const preview=fixture([
  ["Mail",110,140,80],["3",155,250,15],
  ["8",80,290,24],["Aster",306,265,90],["394,093",306,330,110],
  ["9",80,456,24],["Birch",306,431,90],["389,794",306,481,110],
  ["10",76,622,28],["Cedar",306,597,90],["372,893",306,647,110],
  ["11",76,788,28],["Delta",306,763,90],["0",306,865,18],
  ["12",76,954,28],["Elm",306,929,90],["0",306,979,18],
  ["Delete",410,1100,85]]);
 const parsed=parseScreenshot(preview,"foundry_results","legion_1","scroll");
 expect(parsed.rows.map(r=>[r.rank,r.nickname,r.points])).toEqual([[8,"Aster",394093],[9,"Birch",389794],[10,"Cedar",372893],[11,"Delta",0],[12,"Elm",0]]);
 expect(parsed.rows[0].avatarRegion?.size).toBeGreaterThan(20);
});
it("does not mistake an isolated low rank near the top of a scrolled page for a genuine row",()=>{
 const words:[string,number,number,number][]=[["3",80,230,20],["Delete",410,1250,85]];
 for(let rank=8;rank<=12;rank++){const y=300+(rank-8)*166;words.push([String(rank),80,y+20,24],["Player"+rank,306,y,120],[String(1000-rank),306,y+45,100]);}
 expect(parseScreenshot(fixture(words),"foundry_results","legion_1","scroll").rows.map(r=>r.rank)).toEqual([8,9,10,11,12]);
});
