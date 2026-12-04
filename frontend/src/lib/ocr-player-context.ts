import type {BearOcrScope} from "./bearCycle";
import type {Player} from "./types";
import {normalizeName} from "./ocrParser";

export function previousOcrNames(player:Player){
 const seen=new Set([normalizeName(player.nickname??"").toLocaleLowerCase()]);
 const names=[...(player.nickname_history??[]).slice().reverse().map(entry=>entry.nickname),...(player.nickname_aliases??[])];
 return names.map(n=>n.trim()).filter(n=>{
  const key=normalizeName(n).toLocaleLowerCase();
  if(!key||seen.has(key))return false;
  seen.add(key);
  return true;
 });
}
export function eventOcrHome(fid:string,scope:BearOcrScope|undefined){
 if(!scope)return null;
 if(scope.conflicts.has(fid))return "conflict";
 const home=scope.homes[fid];
 return !home?"unknown":home===scope.primaryId?"primary":"outside";
}
export function ocrContextCandidates(players:Player[],selected:string,nickname:string,unreadable:boolean,searching:boolean){
 // For an unnamed row, show unnamed candidates first for comparison without
 // changing the matching algorithm or selecting anyone automatically.
 const nicknameKey=normalizeName(nickname).toLocaleLowerCase();
 const same=(p:Player)=>unreadable?!p.nickname?.trim():!!nicknameKey&&[p.nickname??"",...previousOcrNames(p)].some(n=>normalizeName(n).toLocaleLowerCase()===nicknameKey);
 const others=players.filter(p=>p.fid!==selected);
 return (searching?others:[...others.filter(same),...others.filter(p=>!same(p))]).slice(0,6);
}
