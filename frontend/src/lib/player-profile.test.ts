import {describe, expect, it} from "vitest";
import {dailyGameTrend, profileHref, readProfileLocation} from "./player-profile";
import type {Player} from "./types";

describe("player profile navigation", () => {
  it("preserves the analytics range in a shareable URL and defaults safely", () => {
    const range = {start:"2026-11-28",end:"2026-12-03"};
    expect(profileHref("a/b","participation",range)).toBe("/players/a%2Fb?tab=participation&start=2026-11-28&end=2026-12-03");
    expect(readProfileLocation("?tab=participation&start=2026-11-28&end=2026-12-03")).toEqual({section:"participation",range});
    expect(readProfileLocation("?tab=unknown&start=2026-02-31&end=2026-03-03")).toEqual({section:"game",range:undefined});
    expect(readProfileLocation("?tab=history&start=2026-12-03&end=2026-11-28")).toEqual({section:"history",range:undefined});
  });
});

describe("game trend", () => {
  it("uses the last UTC-day observation and keeps gaps, nulls and real zeros distinct", () => {
    const point = (source_observed_at:string,power:number|null,kills:number|null):NonNullable<Player["stat_history"]>[number] => ({
      source_observed_at,power,kills,received_at:"2026-12-03",alliance_id:"a",alliance_rank:null,state_id:null,furnace_level:null,
    });
    const data = [
      point("2026-12-03T23:59:00Z",15,15), point("2026-12-02T08:00:00Z",55,0),
      point("2026-11-30T12:00:00Z",50,null), point("2026-11-30T10:00:00Z",40,6),
      point("2026-11-28T00:00:00Z",30,3), point("2026-11-26T23:59:00Z",20,2),
      point("not a date",1,1),
    ];
    const now = new Date("2026-12-03T10:00:00Z");
    expect(dailyGameTrend(data,"power",7,now).map(x=>x.value)).toEqual([null,30,null,50,null,55,null]);
    expect(dailyGameTrend(data,"kills",7,now).map(x=>x.value)).toEqual([null,3,null,null,null,0,null]);
    expect(dailyGameTrend(data,"power",30,now)).toHaveLength(30);
  });
});
