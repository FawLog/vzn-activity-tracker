import {gameCatalogText} from "./i18n/game-catalog-text";
import {getLocale,translateLabel,plural,type Locale} from "./i18n";
import {gameTitle,gameSearchTitles} from "./i18n/game-terms";
import type { EventDetailsData } from "./event-rewards";
import { catalog, catalogVersion, stateTimeline } from "virtual:wos-event-catalog";

export type RepeatRule =
  | {kind:"none"}
  | {kind:"every";every:number;unit:"hours"|"days"|"weeks"|"months"}
  | {kind:"weekly";weekdays:string[]};
export interface GameRun {
  label?:string;
  length:number;
  unit:"minutes"|"hours"|"days";
  startWeekday?:string;
  startTimeUtc?:string;
}
export interface GameStage {id:string;name?:string;note?:string}
export interface GameEventSummary {
  id:string;
  name:string;
  category:string;
  description:string;
  icon:string|null;
  frequency?:string;
  duration?:string;
  schedule?:{repeat?:RepeatRule;runs?:GameRun[]};
  scheduleOverride?:{source:string;checkedOn:string;note:string};
  scheduleDependency?:{parent:string|null;label:string;follow:boolean};
  requirements?:string[];
  phases?:{name:string;description:string}[];
  unlockDay?:number;
  stages:GameStage[];
  details:EventDetailsData;
  dayCount:number;
  missionCount:number;
  hasVariants:boolean;
}
export interface StateMilestone {day:number;eventIds:string[];heroIds:string[];petIds:string[];expertIds:string[];fireCrystalLevelIds:string[];unlocks:{name:string;requirement?:string}[]}
export { catalogVersion, stateTimeline };
export const gameEvents:readonly GameEventSummary[] = [...catalog].sort((a,b)=>a.name.localeCompare(b.name));
const byId = new Map(gameEvents.map(e=>[e.id,e]));
const calendarIds:Readonly<Record<string,string>> = {
  bear_trap:"bear-hunt", foundry:"foundry-battle", canyon:"canyon-clash",
  alliance_championship:"alliance-championship", alliance_mobilization:"alliance-mobilization",
  alliance_showdown:"alliance-showdown", svs_preparation:"svs-state-of-power",
  svs_battle:"svs-state-of-power", svs_matchmaking:"svs-state-of-power", svs_triage:"svs-state-of-power", castle_battle:"sunfire-castle",
};
export function gameEventForCalendar(type:string):GameEventSummary|undefined {
  const id=type.startsWith("game:")?type.slice(5):calendarIds[type];
  return id?byId.get(id):undefined;
}
export function gameEventTitle(event:GameEventSummary,locale:Locale=getLocale()):string{return gameTitle(event.id,event.name,locale)}
export function searchGameEvents(query:string,category:string="all"):GameEventSummary[]{
  const term=query.trim().toLowerCase();
  return gameEvents.filter(e=>(category==="all"||e.category===category)&&(!term||gameSearchTitles(e.id,e.name).some(name=>name.toLowerCase().includes(term))||e.id.includes(term)));
}
export function repeatLabel(rule?:RepeatRule):string{
  if(!rule)return translateLabel("Repeat rule unavailable");
  if(rule.kind==="none")return translateLabel("One-time event");
  if(rule.kind==="weekly")return translateLabel("Weekly")+" · "+rule.weekdays.map(day=>getLocale()==="ru"?translateLabel(day[0].toUpperCase()+day.slice(1)):day).join(", ");
  if(getLocale()==="ru"){const forms={hours:{one:"час",few:"часа",many:"часов",other:"часа"},days:{one:"день",few:"дня",many:"дней",other:"дня"},weeks:{one:"неделю",few:"недели",many:"недель",other:"недели"},months:{one:"месяц",few:"месяца",many:"месяцев",other:"месяца"}};return translateLabel("Every {n} {unit}",{n:rule.every.toLocaleString("ru"),unit:plural(rule.every,forms[rule.unit])})}
  return "Every "+rule.every+" "+(rule.every===1?rule.unit.slice(0,-1):rule.unit);
}

export const extraCalendarEvents=gameEvents.filter(e=>!Object.values(calendarIds).includes(e.id));

export function eventRepeatLabel(event:GameEventSummary):string{
  if(event.scheduleDependency)return translateLabel("Follows")+" "+gameCatalogText(event.scheduleDependency.label,getLocale())+(event.schedule?.repeat?" · "+repeatLabel(event.schedule.repeat):"");
  if(event.schedule?.repeat)return repeatLabel(event.schedule.repeat);
  if(event.frequency)return gameCatalogText(event.frequency,getLocale());
  return translateLabel("Repeat rule unavailable — set manually");
}
export function followType(type:string):boolean{
  return gameEventForCalendar(type)?.scheduleDependency?.follow===true;
}
