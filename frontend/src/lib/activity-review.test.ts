import {expect,it} from "vitest";
import {reviewFacts,reviewState,trend,calendarRanges,calendarEvidence,previousPeriod} from "./activity-review";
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
