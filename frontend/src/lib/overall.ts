import type {ActivityPlayer,AnalyticsReport,Counts} from "./analytics";

export const overallWeights={attendance:50,contribution:30,reliability:20} as const;
export type Dimension=keyof typeof overallWeights;
export type OverallRow={player:ActivityPlayer;score:number|null;attendance:number|null;contribution:number|null;reliability:number|null;missed:number;noShows:number;excused:number;unknown:number;unobserved:number;lastActivity:string|null;observed:number;expected:number;weight:number;provisional:boolean;contributionSamples:number;partialContribution:boolean;outside:number;unresolvedHome:number;unverifiedEvidence:number;coverageAvailable:boolean;coverageExcused:number;effectiveWeights:Record<Dimension,number>;knownAttendance:number;knownReliability:number;registeredReliability:number;reasons:string[]};
const attendanceKinds=["bear_trap","foundry","canyon","alliance_championship"] as const;
const sum=(values:Array<Counts|undefined>,key:"positive"|"negative"|"unknown"|"excused")=>values.reduce((n,c)=>n+(c?.[key]??0),0);
const rate=(values:Array<Counts|undefined>)=>{const p=sum(values,"positive"),n=sum(values,"negative");return p+n?100*p/(p+n):null};

// Midrank percentile between observed peers, with identical scores tied.
// Explicit zero is a real observation; a missing score never enters the distribution.
export function relativePoints(points:Record<string,string>):Map<string,number>{
 const entries=Object.entries(points).filter(([,v])=>/^\d+$/.test(v)).map(([fid,v])=>({fid,value:BigInt(v)}));
 entries.sort((a,b)=>a.value===b.value?0:a.value<b.value?-1:1);
 const result=new Map<string,number>();
 if(entries.length<2)return result;
 for(let i=0;i<entries.length;){
  let j=i+1;while(j<entries.length&&entries[j].value===entries[i].value)j++;
  const percentile=100*(i+j-1)/2/(entries.length-1);
  for(let k=i;k<j;k++)result.set(entries[k].fid,percentile);
  i=j;
 }
 return result;
}
export function overallRows(report:AnalyticsReport):OverallRow[]{
 const events=report.events.filter(e=>e.event_type==="alliance_mobilization"||attendanceKinds.some(k=>k===e.event_type));
 const contribution=events.filter(e=>e.event_type==="alliance_mobilization").map(e=>({e,relative:relativePoints(e.contribution_points??{})}));
 return report.players.filter(p=>p.group_status==="active"&&(!report.alliance_id||p.primary_alliance_id===report.alliance_id)).map(player=>{
  const m=player.metrics;
  const attendanceCounts=attendanceKinds.map(k=>k==="alliance_championship"?m[k]?.registration:m[k]?.attendance);
  const reliabilityCounts=[m.foundry?.reliability,m.canyon?.reliability];
  const samples=contribution.filter(c=>c.relative.has(player.fid));
  const partialContribution=samples.some(c=>!c.e.contribution_complete);
  const values:Record<Dimension,number|null>={attendance:rate(attendanceCounts),reliability:rate(reliabilityCounts),contribution:samples.length?samples.reduce((n,c)=>n+c.relative.get(player.fid)!,0)/samples.length:null};
  let weight=0,total=0;
  for(const k of Object.keys(overallWeights) as Dimension[]){const value=values[k];if(value!==null){weight+=overallWeights[k];total+=overallWeights[k]*value}}
  const coverage=player.overall_coverage;
  const cells=events.map(e=>({e,cell:e.activity_cells[player.fid]}));
  // Older/mocked responses cannot establish an individual historical window.
  // Never substitute the entire group event count for confirmed eligibility.
  const observed=coverage?.resolved??0,expected=coverage?.expected??0;
  const unknown=coverage?.unknown??0,unobserved=coverage?.unobserved??0;
  const outside=coverage?.outside??0,unresolvedHome=coverage?.unresolved_home??events.length;
  const unverifiedEvidence=coverage?.unverified_evidence??cells.filter(({cell})=>cell!==undefined).length;
  const knownActivity=cells.filter(({cell,e})=>(cell==="positive"||cell==="present_no_show"||cell==="no_show")||(e.event_type==="alliance_mobilization"&&/^\d+$/.test(e.contribution_points?.[player.fid]??"")&&BigInt(e.contribution_points![player.fid])>0n));
  const lastActivity=coverage?coverage.last_activity:knownActivity.reduce<string|null>((latest,{e})=>latest===null||e.occurred_on>latest?e.occurred_on:latest,null);
  const knownAttendance=sum(attendanceCounts,"positive")+sum(attendanceCounts,"negative");
  const knownReliability=sum(reliabilityCounts,"positive")+sum(reliabilityCounts,"negative");
  const unknownReliability=sum(reliabilityCounts,"unknown");
  const registeredReliability=knownReliability+unknownReliability+sum(reliabilityCounts,"excused");
  const effectiveWeights=Object.fromEntries((Object.keys(overallWeights) as Dimension[]).map(k=>[k,weight&&values[k]!==null?100*overallWeights[k]/weight:0])) as Record<Dimension,number>;
  const reasons:string[]=[];
  if(!coverage)reasons.push("Personal membership coverage unavailable");
  if(weight<100)reasons.push("Missing score dimensions");
  if(partialContribution)reasons.push("Incomplete Mobilization peer lists");
  if(contribution.some(c=>c.e.contribution_points?.[player.fid]!==undefined&&!c.relative.has(player.fid)))reasons.push("Mobilization result has no comparable peers");
  if((coverage?.partial_battles??0)>0)reasons.push("Incomplete Foundry / Canyon evidence");
  if(unknown+unobserved>0)reasons.push("Unresolved eligible event results");
  if(unresolvedHome>0)reasons.push("Unresolved historical membership");
  if(knownAttendance+samples.length<3)reasons.push("Fewer than three attendance or contribution observations");
  if(unknownReliability>0)reasons.push("Unknown registered-legion outcomes");
  return {player,...values,score:weight?total/weight:null,weight,effectiveWeights,knownAttendance,knownReliability,registeredReliability,missed:sum(attendanceCounts.slice(0,3),"negative"),noShows:sum(reliabilityCounts,"negative"),excused:sum(attendanceCounts,"excused"),unknown,unobserved,lastActivity,observed,expected,outside,unresolvedHome,unverifiedEvidence,coverageAvailable:!!coverage,coverageExcused:coverage?.excused??0,contributionSamples:samples.length,partialContribution,reasons,provisional:reasons.length>0};
 });
}
export type OverallSort="score"|"name"|"attendance"|"contribution"|"reliability"|"missed"|"noShows"|"excused"|"lastActivity"|"coverage";
export function sortOverall(rows:OverallRow[],key:OverallSort,descending:boolean){
 const value=(r:OverallRow)=>key==="name"?(r.player.nickname??r.player.fid):key==="coverage"?(r.expected?r.observed/r.expected:null):r[key];
 return [...rows].sort((a,b)=>{
  const x=value(a),y=value(b);
  if(x===null||y===null)return x===null?(y===null?a.player.fid.localeCompare(b.player.fid):1):-1;
  const cmp=typeof x==="string"&&typeof y==="string"?x.localeCompare(y):Number(x)-Number(y);
  return (descending?-1:1)*cmp||a.player.fid.localeCompare(b.player.fid);
 });
}
