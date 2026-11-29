import type {FoundryReport} from "./ocrParser";
import type {ReviewRow} from "./ocrReview";

export function classifyOcrWarnings(warnings:string[],rows:ReviewRow[],eventType:string,conflicts:Set<string>,report?:FoundryReport){
 const information:string[]=[],actionable=new Map<string,Set<string>>();
 for(const warning of new Set(warnings)){
  const split=warning.indexOf(": "),source=split<0?"":warning.slice(0,split),message=split<0?warning:warning.slice(split+2);
  const rank=message.match(/^Rank (\d+): (nickname|points) unreadable/);
  const selected=rank?rows.filter(r=>r.include&&r.rank===Number(rank[1])):[];
  const resolved=rank&&selected.length===1&&!conflicts.has(selected[0].fid)&&((eventType==="foundry_results"||eventType==="canyon_results")&&(rank[2]==="nickname"?!!selected[0].fid&&selected[0].match!=="unknown":Number.isSafeInteger(selected[0].points)&&(selected[0].points??-1)>=0));
  if(/^(?:Personal results:|Registration rows:|In-game combatant list:)/.test(message)||report?.stats.some(stat=>message===stat.label+": total unreadable on this screenshot.")||resolved){
   information.push(warning);continue;
  }
  const sources=actionable.get(message)??new Set<string>();
  if(source)sources.add(source);
  actionable.set(message,sources);
 }
 return {information,attention:[...actionable].map(([message,sources])=>sources.size?message+" ("+[...sources].join(", ")+")":message)};
}
