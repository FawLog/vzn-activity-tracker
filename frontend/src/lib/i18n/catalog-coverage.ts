import type {GameEventSummary} from "../game-event-catalog";
import type {Locale} from "./index";
import {gameTitle} from "./game-terms";
import {gameCatalogText} from "./game-catalog-text";
import {gameRewardName} from "./game-items";

export type CatalogTermKind="event"|"reward"|"text";
export interface CatalogTerm {kind:CatalogTermKind;id?:string;source:string;translated:string;events:string[];occurrences:number}
// Audit only display fields in the projected catalog, never technical IDs,
// numeric metrics, date logic, or arbitrary OCR/user data.
const textKeys=new Set(["name","description","frequency","duration","note","label","action","group","requirement","requirements","scoreUnit","missionPointsLabel","basedOn","groupRanking","skill"]);
export function catalogCoverage(events:readonly GameEventSummary[],locale:Locale){
 const terms=new Map<string,CatalogTerm>();
 function add(kind:CatalogTermKind,event:string,source:string,translated:string,id?:string){
  if(!source.trim()||!/[A-Za-z]/.test(source))return;
  const key=JSON.stringify([kind,id??"",source]);
  const existing=terms.get(key);
  if(existing){existing.occurrences++;if(!existing.events.includes(event))existing.events.push(event)}
  else terms.set(key,{kind,id,source,translated,events:[event],occurrences:1});
 }
 function walk(value:unknown,event:string,field="",reward=false){
  if(typeof value==="string"){if(textKeys.has(field))add("text",event,value,gameCatalogText(value,locale));return}
  if(Array.isArray(value)){for(const entry of value)walk(entry,event,field,reward);return}
  if(!value||typeof value!=="object")return;
  const row=value as Record<string,unknown>;
  if(reward&&typeof row.name==="string"){
   const itemId=typeof row.itemId==="string"?row.itemId:undefined;
   const decorationId=typeof row.decorationId==="string"?row.decorationId:undefined;
   add("reward",event,row.name,gameRewardName({name:row.name,itemId,decorationId},locale),itemId??(decorationId?"decoration:"+decorationId:undefined));
  }
  for(const [key,child] of Object.entries(row)){
   if(reward&&key==="name")continue;
   walk(child,event,key,key==="rewards"||key==="reward");
  }
 }
 for(const event of events){
  add("event",event.id,event.name,gameTitle(event.id,event.name,locale),event.id);
  for(const field of ["description","frequency","duration","requirements","phases","stages","schedule","scheduleOverride","scheduleDependency","details"] as const)walk(event[field],event.id,field);
 }
 const entries=[...terms.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||(a.id??"").localeCompare(b.id??"")||a.source.localeCompare(b.source));
 const missing=locale==="en"?[]:entries.filter(term=>term.translated===term.source);
 const summary=Object.fromEntries((["event","reward","text"] as const).map(kind=>{const total=entries.filter(t=>t.kind===kind).length;const untranslated=missing.filter(t=>t.kind===kind).length;return [kind,{total,translated:total-untranslated,untranslated}]}));
 return {summary,missing,entries};
}
