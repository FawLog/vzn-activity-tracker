import type { Player } from "./types";
import { normalizeName } from "./ocrParser";
type Candidate = Pick<Player,"fid"|"nickname"> & {nickname_aliases?:string[]};
const aliases=(p:Candidate)=>[p.nickname??"",...(p.nickname_aliases??[])];
const compact = (s:string) => normalizeName(s).normalize("NFKD").toLowerCase().replace(/\p{M}/gu,"").replace(/[^\p{L}\p{N}]/gu,"");
function distance(a:string,b:string):number {
 const x=Array.from(a),y=Array.from(b);let prev=y.map((_,i)=>i+1);prev.unshift(0);
 for(let i=0;i<x.length;i++){const next=[i+1];for(let j=0;j<y.length;j++)next.push(Math.min(next[j]+1,prev[j+1]+1,prev[j]+(x[i]===y[j]?0:1)));prev=next}
 return prev[y.length];
}
function score(name:string,other:string):number {
 const a=compact(name),b=compact(other);if(!a||!b)return 0;
 if(a===b)return 1;
 const length=Math.max(Array.from(a).length,Array.from(b).length);
 if(Math.min(Array.from(a).length,Array.from(b).length)<4)return 0;
 const edit=1-distance(a,b)/length;
 // OCR can turn decorative suffixes into letters/digits, or omit them.
 // Only propose a distinctive shared prefix; never treat it as an exact match.
 const x=Array.from(a),y=Array.from(b);let prefix=0;
 while(prefix<Math.min(x.length,y.length)&&x[prefix]===y[prefix])prefix++;
 const shared=prefix>=4&&prefix/Math.min(x.length,y.length)>=.6&&prefix/length>=.5?.83:0;
 return Math.max(edit,shared);
}
function ranked<T extends Candidate>(name:string,players:T[]){return players.map(p=>({p,score:Math.max(...aliases(p).map(alias=>score(name,alias)))})).sort((a,b)=>b.score-a.score||(a.p.nickname??"").localeCompare(b.p.nickname??"")||a.p.fid.localeCompare(b.p.fid))}
export function rankedPlayers<T extends Candidate>(name:string,players:T[]):T[]{return ranked(name,players).map(x=>x.p)}
export function matchPlayer(name:string,players:Candidate[]):{fid:string;match:"exact"|"suggested"|"unknown"}{
 const exact=players.filter(p=>p.nickname&&normalizeName(p.nickname)===normalizeName(name));
 const historical=players.filter(p=>aliases(p).some(alias=>normalizeName(alias)===normalizeName(name)));
 if(historical.length>1)return {fid:"",match:"unknown"};
 if(exact.length===1)return {fid:exact[0].fid,match:"exact"};
 if(historical.length===1)return {fid:historical[0].fid,match:"suggested"};
 if(exact.length>1)return {fid:"",match:"unknown"};
 const [first,second]=ranked(name,players);
 if(first&&first.score>=.70&&first.score-(second?.score??0)>=.08&&(compact(name).length>=4||first.score===1&&compact(name).length>=2))return {fid:first.p.fid,match:"suggested"};
 return {fid:"",match:"unknown"};
}

export function filterOcrPlayers<T extends Candidate>(query:string,players:T[],selected:string):T[]{
 const q=query.trim().toLowerCase(),key=compact(q);
 if(!q)return players;
 return players.filter(p=>p.fid===selected||p.fid.toLowerCase().includes(q)||aliases(p).some(a=>a.toLowerCase().includes(q)||!!key&&compact(a).includes(key)));
}
