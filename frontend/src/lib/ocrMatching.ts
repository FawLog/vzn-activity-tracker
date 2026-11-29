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


export type RememberedOcrName={name:string;fid:string;nickname:string;confirmedAt:number};
const REMEMBER_TTL=90*24*60*60*1000;
const REMEMBER_LIMIT=300;
const rememberKey=(groupId:string)=>"vzn-ocr-names:v1:"+encodeURIComponent(groupId);
const validName=(s:string)=>s.length<=160&&compact(s).length>=2&&!/^unreadable nickname\b/iu.test(s);
export function validRememberedNames(value:unknown,now=Date.now()):RememberedOcrName[]{
 if(!Array.isArray(value))return [];
 return value.filter((v):v is RememberedOcrName=>!!v&&typeof v.name==="string"&&validName(v.name)&&typeof v.fid==="string"&&v.fid.length>0&&v.fid.length<=64&&typeof v.nickname==="string"&&v.nickname.length<=160&&typeof v.confirmedAt==="number"&&v.confirmedAt<=now&&v.confirmedAt>now-REMEMBER_TTL).sort((a,b)=>b.confirmedAt-a.confirmedAt).slice(0,REMEMBER_LIMIT);
}
export function readRememberedNames(groupId:string):RememberedOcrName[]{
 try{return validRememberedNames(JSON.parse(localStorage.getItem(rememberKey(groupId))??"[]"))}catch{return []}
}
export function clearRememberedNames(groupId:string):boolean{
 try{localStorage.removeItem(rememberKey(groupId));return true}catch{return false}
}
export function rememberOcrNames(existing:RememberedOcrName[],rows:{nickname:string;fid:string;include:boolean;match:string;unreadableName?:boolean}[],players:Candidate[],now=Date.now()):RememberedOcrName[]{
 const records=validRememberedNames(existing,now);
 for(const row of rows){
  if(!row.include||row.unreadableName||row.match==="unknown"||row.match==="exact"||!validName(row.nickname))continue;
  const player=players.find(p=>p.fid===row.fid);
  if(!player?.nickname||!validName(player.nickname))continue;
  const name=normalizeName(row.nickname);
  const old=records.findIndex(r=>r.name===name&&r.fid===row.fid);
  if(old>=0)records.splice(old,1);
  records.unshift({name,fid:player.fid,nickname:player.nickname,confirmedAt:now});
 }
 // Competing saved mappings are retained, never silently overwritten.
 return validRememberedNames(records,now);
}
export function storeRememberedNames(groupId:string,rows:Parameters<typeof rememberOcrNames>[1],players:Candidate[]):boolean{
 try{const values=rememberOcrNames(readRememberedNames(groupId),rows,players);localStorage.setItem(rememberKey(groupId),JSON.stringify(values));return true}catch{return false}
}
export function matchPlayerWithRemembered(name:string,players:Candidate[],remembered:RememberedOcrName[]):{fid:string;match:"exact"|"suggested"|"unknown";remembered?:boolean}{
 const normal=matchPlayer(name,players);
 if(!validName(name))return normal;
 const key=normalizeName(name),nameCompact=compact(name);
 const records=remembered.filter(r=>r.name===key);
 if(!records.length)return normal;
 const ids=new Set(records.map(r=>r.fid));
 if(ids.size!==1)return {fid:"",match:"unknown"};
 const record=records[0],player=players.find(p=>p.fid===record.fid);
 if(!player?.nickname||normalizeName(player.nickname)!==normalizeName(record.nickname))return normal;
 // A remembered alias must not override a currently used nickname, a
 // competing historical alias, or a strong new fuzzy match.
 const competing=players.some(p=>p.fid!==player.fid&&aliases(p).some(a=>normalizeName(a)===key||!!nameCompact&&compact(a)===nameCompact||score(name,a)>=.70));
 if(competing||normal.fid&&normal.fid!==player.fid)return {fid:"",match:"unknown"};
 return normal.match==="exact"?normal:{fid:player.fid,match:"exact",remembered:true};
}
