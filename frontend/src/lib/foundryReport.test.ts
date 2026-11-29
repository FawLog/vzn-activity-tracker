import {expect,it} from "vitest";
import {foundryReportReady,mergeFoundryReports} from "./foundryReport";
import type {FoundryReport} from "./ocrParser";
it("merges partial reports and rejects contradictory header or tally",()=>{
 const banner:FoundryReport={legion:1,own_tag:"VZN",own_state:"4284",own_name:"ValiantZenith",stats:[]};
 const tally:FoundryReport={stats:[{label:"KO Rewards",value:"12300880",mvp_value:3061640}]};
 expect(foundryReportReady(tally)).toBe(false);
 const combined=mergeFoundryReports([banner,tally,{stats:[{...tally.stats[0],mvp:"Manual name"}]}]);
 expect(combined.conflicts).toEqual([]);
 expect(foundryReportReady(combined.report)).toBe(true);
 expect(combined.report?.stats).toEqual([{...tally.stats[0],mvp:"Manual name"}]);
 expect(mergeFoundryReports([banner,{...banner,legion:2}]).conflicts).toHaveLength(1);
 expect(mergeFoundryReports([tally,{stats:[{...tally.stats[0],value:"123"}]}]).conflicts).toHaveLength(1);
});
