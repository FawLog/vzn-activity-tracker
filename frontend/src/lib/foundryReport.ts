import type {FoundryReport,FoundryStat} from "./ocrParser";

export function foundryReportReady(report?:FoundryReport):boolean{
 return !!(report&&(report.legion===1||report.legion===2)&&report.own_tag&&report.own_name&&report.own_state);
}
export function mergeFoundryReports(reports:FoundryReport[]){
 const conflicts:string[]=[];
 if(!reports.length)return {conflicts};
 const report:FoundryReport={stats:[]};
 const stats=new Map<string,FoundryStat>();
 for(const page of reports){
  for(const key of ["legion","own_tag","own_name","own_state","reported_at","ranking_size"] as const){
   const value=page[key];if(value===undefined||value===null)continue;
   if(report[key]!==undefined&&report[key]!==value)conflicts.push("Conflicting Foundry report "+key);
   else Object.assign(report,{[key]:value});
  }
  for(const stat of page.stats){
   const prior=stats.get(stat.label);
   if(prior&&(prior.value!==stat.value||prior.mvp&&stat.mvp&&prior.mvp!==stat.mvp||prior.mvp_value!=null&&stat.mvp_value!=null&&prior.mvp_value!==stat.mvp_value)){conflicts.push("Conflicting Foundry tally: "+stat.label);continue}
   stats.set(stat.label,{label:stat.label,value:stat.value,...(prior?.mvp||stat.mvp?{mvp:prior?.mvp||stat.mvp}:{}),...(prior?.mvp_value!=null||stat.mvp_value!=null?{mvp_value:prior?.mvp_value??stat.mvp_value}:{})});
  }
 }
 report.stats=[...stats.values()];
 return {report,conflicts:[...new Set(conflicts)]};
}
