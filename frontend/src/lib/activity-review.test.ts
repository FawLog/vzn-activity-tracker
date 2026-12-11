import {expect,it} from "vitest";
import {reviewFacts,reviewState,matrixReviewState,trend,calendarRanges,calendarEvidence,previousPeriod,matchesCriteria,matchesReview,weeklyActivity,slotStatus,matrixWeeks,compareActualAttendance,attendanceChatBlocks} from "./activity-review";
import type {ActivityPlayer,PersonalActivityCell,AnalyticsReport} from "./analytics";
import type {CalendarOccurrence} from "./calendar";
const player={fid:"p"} as ActivityPlayer;
const cell=(home:PersonalActivityCell["home"],outcome:PersonalActivityCell["outcome"],recorded=true):PersonalActivityCell=>({home,outcome,recorded,registration:null,partial_battle:false});
const event=(day:string,value:PersonalActivityCell,kind="bear_trap")=>({id:day,event_type:kind,occurred_on:day,personal_activity:{p:value},activity_cells:{p:value.outcome},recorded_players:Number(value.recorded),unknown_home_players:Number(value.home==="unresolved"),session_count:1,metrics:{observed_events:1,observed_sessions:1}} satisfies AnalyticsReport["events"][number]);
it("keeps outside and unresolved distinct, breaks a miss streak on uncertainty and separates registration",()=>{
 const events=[event("2026-01-01",cell("outside","unknown",false)),event("2026-01-02",cell("primary","negative")),event("2026-01-03",cell("unresolved","positive")),event("2026-01-04",cell("primary","no_show"),"foundry"),event("2026-01-05",cell("primary","positive"),"alliance_championship")];
 events[3].personal_activity!.p.registration="positive";
 const f=reviewFacts(events,player);
 expect([f.outside,f.unknown,f.missed,f.streak,f.attended,f.registered]).toEqual([1,1,2,1,1,2]);
 expect(f.lastParticipation).toBe("2026-01-03");expect(f.lastRegistration).toBe("2026-01-05");
 expect(f.comparable).toBe(false);expect(trend(f,f)).toBeNull();
 expect(reviewState(cell("primary","unknown",false))).toBe("unobserved");
});
it("counts same-day misses once and compares only fully resolved periods",()=>{
 const events=[event("2026-01-01",cell("primary","negative")),event("2026-01-01",cell("primary","negative")),event("2026-01-02",cell("primary","negative"))];
 const f=reviewFacts(events,player);expect(f.streak).toBe(2);expect(f.rate).toBe(0);
 const prev=reviewFacts(events.map(e=>({...e,personal_activity:{p:cell("primary","positive")}})),player);expect(trend(f,prev)).toBe(-100);
});
it("calendar ranges cover inclusive dates and count only elapsed confirmed participation slots",()=>{
 expect(previousPeriod("2026-03-01","2026-03-07")).toEqual({start:"2026-02-22",end:"2026-02-28"});
 expect(calendarRanges("2026-01-01","2026-04-04")).toEqual([{start:"2026-01-01",end:"2026-04-04"},{start:"2026-04-04",end:"2026-04-05"}]);
 const base={id:"a",scope:"alliance",event_type:"bear_trap",schedule_status:"scheduled",confidence:"confirmed",starts_at:"2026-01-02",ends_at:null,precision:"date"} as CalendarOccurrence;
 const published={...base,id:"b",review:{publication:"published"}} as CalendarOccurrence;
 const draft={...base,id:"c",review:{publication:"draft"}} as CalendarOccurrence;
 expect(calendarEvidence([base,published,draft,{...base,id:"d",confidence:"estimated"},{...base,id:"e",schedule_status:"cancelled"},{...base,id:"f",starts_at:"2026-01-03"},{...base,id:"g",event_type:"foundry",phase:"Voting",cycle_id:"x"}],"2026-01-01","2026-01-03",new Date("2026-01-03T12:00Z"))).toEqual({total:3,published:1,drafts:1,unlinked:1});
});

it("does not confuse lack of selection with confirmed absence or small samples with adequate evidence",()=>{
 const events=[event("2026-01-03",cell("primary","not_registered"),"foundry"),event("2026-01-04",cell("primary","no_show"),"canyon")];
 const f=reviewFacts(events,player);
 expect([f.missed,f.confirmedAbsences,f.notSelected,f.noShows]).toEqual([2,1,1,1]);
 expect(matchesReview("unknown",f,player,"2026-01-01","2026-01-07",null)).toBe(true);
 expect(matchesCriteria(f,{maxRate:"30",minAbsences:"2",enough:false})).toBe(false);
 expect(matchesCriteria(f,{maxRate:"30",minAbsences:"1",enough:false})).toBe(true);
 expect(matchesCriteria(f,{maxRate:"30",minAbsences:"1",enough:true})).toBe(false);
 const incomplete=events.map(e=>({...e,personal_activity:{p:{...e.personal_activity.p,partial_battle:true}}}));
 expect(reviewFacts([...incomplete,...incomplete],player).comparable).toBe(false);
});
it("only championship registration does not establish actual attendance; gaps remain null",()=>{
 const events=[1,2,3].map(n=>event("2026-01-0"+n,cell("primary","positive"),"alliance_championship"));
 const f=reviewFacts(events,player);
 expect([f.attended,f.registered,f.lastParticipation,f.lastRegistration,f.rate]).toEqual([0,3,null,"2026-01-03",100]);
 const weeks=weeklyActivity(events,player,"2026-01-01","2026-01-14");
 expect(weeks.map(w=>w.rate)).toEqual([100,null]);
 expect(matrixWeeks(events)).toEqual(["2025-12-29"]);
});
it("counts published result links independently of technical review flags",()=>{
 const row={event_type:"bear_trap",review:{publication:"published",scope:"session",session_count:1,roster:"reviewed",registration:"not_applicable",attendance:"reviewed",results:"reviewed",final_attendance_review:true}} as CalendarOccurrence;
 expect(slotStatus(row)).toBe("published");
 expect(slotStatus({...row,review:{...row.review!,final_attendance_review:false}} )).toBe("published");
 expect(slotStatus({...row,review:{...row.review!,results:"partial"}} )).toBe("published");
 expect(slotStatus({...row,review:{...row.review!,publication:"draft"}})).toBe("draft");
 expect(slotStatus({...row,review:undefined})).toBe("unlinked");
});

it("excused outcomes do not reduce rate or count as confirmed absences; mixed same-day results break the streak",()=>{
 const events=[event("2026-01-01",cell("primary","negative")),event("2026-01-02",cell("primary","excused")),event("2026-01-03",cell("primary","negative")),event("2026-01-03",cell("primary","positive")),event("2026-01-04",cell("primary","negative"))];
 const f=reviewFacts(events,player);
 expect([f.excused,f.known,f.confirmedAbsences,f.streak,f.rate]).toEqual([1,4,3,1,25]);
 expect(f.comparable).toBe(true);
});

it("separates actionable absences, registered no-shows and unresolved evidence",()=>{
 const bounds=["2026-01-01","2026-01-07"] as const;
 const matches=(filter:"absences"|"noShows"|"issues",e:ReturnType<typeof event>)=>
  matchesReview(filter,reviewFacts([e],player),player,...bounds,null);
 const fixtures=[
  [event("2026-01-01",cell("primary","negative")), [true,false,false]],
  [event("2026-01-02",cell("primary","no_show"),"foundry"), [false,true,false]],
  [event("2026-01-03",cell("primary","present_no_show"),"canyon"), [false,true,false]],
  [event("2026-01-04",cell("primary","not_registered"),"foundry"), [false,false,false]],
  [event("2026-01-05",cell("primary","negative"),"alliance_championship"), [false,false,false]],
  [event("2026-01-05",cell("primary","excused")), [false,false,false]],
  [event("2026-01-05",cell("primary","unknown",false)), [false,false,true]],
  [event("2026-01-06",cell("unresolved","unknown",false)), [false,false,false]],
  [event("2026-01-06",cell("unresolved","negative")), [false,false,true]],
  [event("2026-01-06",cell("outside","unknown",false)), [false,false,false]],
  [event("2026-01-07",cell("primary","positive")), [false,false,false]],
 ] as const;
 for(const [e,expected] of fixtures){
  expect((["absences","noShows","issues"] as const).map(f=>matches(f,e)),e.occurred_on).toEqual(expected);
 }
 const presenceWithNoShow=reviewFacts([fixtures[2][0]],player);
 expect(presenceWithNoShow.lastParticipation).toBe("2026-01-03");
 expect(presenceWithNoShow.noShows).toBe(1);
});

it("orders actual attendance in both directions without treating missing or excused records as known zeros",()=>{
 const facts=(...events:ReturnType<typeof event>[])=>reviewFacts(events,player);
 const rows=[
  {id:"unknown",facts:facts(event("2026-01-01",cell("primary","unknown",false)))},
  {id:"excused",facts:facts(event("2026-01-01",cell("primary","excused")))},
  {id:"high",facts:facts(event("2026-01-01",cell("primary","positive")),event("2026-01-02",cell("primary","positive")))},
  {id:"zero",facts:facts(event("2026-01-01",cell("primary","negative")))},
  {id:"partial-positive",facts:facts(event("2026-01-01",cell("unresolved","positive")))},
  {id:"registration-only",facts:facts(event("2026-01-01",cell("primary","positive"),"alliance_championship"))},
 ];
 const sorted=(descending:boolean)=>[...rows].sort((a,b)=>compareActualAttendance(a.facts,b.facts,descending)||a.id.localeCompare(b.id)).map(r=>r.id);
 expect(sorted(false)).toEqual(["zero","partial-positive","high","excused","registration-only","unknown"]);
 expect(sorted(true)).toEqual(["high","partial-positive","zero","excused","registration-only","unknown"]);
});


it("shows only confirmed Championship registration on the matrix, independently of historical home",()=>{
 const kind="alliance_championship";
 const unresolved=cell("unresolved","unknown");
 expect(matrixReviewState({...unresolved,registration:"positive"},kind)).toBe("positive");
 expect(matrixReviewState({...unresolved,registration:"negative"},kind)).toBe("negative");
 expect(matrixReviewState({...unresolved,registration:"excused"},kind)).toBe("excused");
 expect(matrixReviewState(unresolved,kind)).toBe("unresolved");
 expect(matrixReviewState({...unresolved,home:"outside",registration:"positive"},kind)).toBe("outside");
 expect(matrixReviewState(cell("primary","positive"),kind)).toBe("unknown");
 expect(matrixReviewState(cell("primary","unknown",false),kind)).toBe("unobserved");
 expect(matrixReviewState({...unresolved,registration:"positive"},"bear_trap")).toBe("unresolved");
});

it("exports two independently sorted lists of current players using only confirmed outcomes",()=>{
 const players=["Zed","Zero","Unknown","Excused","Not selected","Registered","Two","One","Outside","Former","Academy","New Zero","New Active","Joined Before"].map((nickname,i)=>({fid:String(i),nickname,group_status:i===9?"inactive":"active",primary_alliance_id:i===10?"b":"a",current_home_since:i===11?"2026-01-01":i===12?"2026-01-07":i===13?"2025-12-31":null} as ActivityPlayer));
 const values=(...outcomes:PersonalActivityCell["outcome"][])=>outcomes.map((outcome,i)=>event("2026-01-0"+(i+1),cell("primary",outcome)));
 const champ=event("2026-01-01",cell("primary","negative"),"alliance_championship");
 champ.personal_activity!.p.registration="positive";
 const inputs=[values("negative"),values("no_show","negative","unknown"),values("unknown"),values("excused"),values("not_registered"),[champ],values("positive","present_no_show"),values("positive","negative","not_registered","excused"),[event("2026-01-01",cell("outside","negative"))],values("negative"),values("negative"),values("negative"),values("positive"),values("positive")];
 const facts=new Map(players.map((p,i)=>[p.fid,reviewFacts(inputs[i].map(e=>({...e,personal_activity:{[p.fid]:e.personal_activity!.p}})),p)]));
 const report={players,alliance_id:"a",start:"2026-01-01",end:"2026-01-07"};
 const blocks=attendanceChatBlocks(report,facts);
 expect(blocks.zero.split("\n")).toEqual(["Alliance attendance | 2026-01-01 to 2026-01-07 UTC","No confirmed attendance (2)","Zero: 0/2","Zed: 0/1"]);
 expect(blocks.attended.split("\n").slice(1)).toEqual(["Confirmed attendance (lowest first) (3)","One: 1/2","Joined Before: 1/1","Two: 2/2"]);
 expect(attendanceChatBlocks({...report,players:[]},facts)).toEqual({zero:"",attended:""});
});
