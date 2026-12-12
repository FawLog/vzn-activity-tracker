import {getLocale,t} from "./i18n";
export type CalendarView = "Agenda" | "Week" | "Month";
export type ReviewFlag="reviewed"|"partial"|"not_recorded"|"not_applicable";
export interface CalendarReview {
  event_id?:string;
  publication:"draft"|"published";
  scope:"session"|"event";
  session_count:number;
  roster:ReviewFlag;
  registration:ReviewFlag;
  attendance:ReviewFlag;
  results:ReviewFlag;
  final_attendance_review:boolean|null;
}
export interface CalendarOccurrence {
  follow_rule_id?:string;
  follow_parent_id?:string;
  follow_parent_label?:string;
  follow_active?:boolean;
  review?:CalendarReview;
  rolling_status?:"active"|"stopped"|"conflict";
  entry_cycle_date?:string|null;
  entry_session_key?:string|null;
  id: string;
  group_id: string;
  series_id: string | null;
  cycle_id?: string | null;
  sequence: number;
  event_type: string;
  scope: "alliance" | "state";
  alliance_id: string | null;
  state_id: string;
  starts_at: string;
  ends_at: string | null;
  precision: "date" | "minute";
  phase: string;
  confidence: "confirmed" | "estimated";
  schedule_status: "scheduled" | "cancelled";
  source: "manual" | "recurrence" | "whiteoutstats";
  source_changed?: boolean;
  source_title?: string;
  native_occurrence_id?: string|null;
  revision: number;
}

export const utcDay = (date = new Date()) => date.toISOString().slice(0,10);
export function addDays(day:string, count:number):string {
  const d=new Date(day+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+count);
  return utcDay(d);
}
export function weekStart(day:string):string {
  const weekday=new Date(day+"T00:00:00Z").getUTCDay();
  return addDays(day,-((weekday+6)%7));
}
export function monthStart(day:string):string {return day.slice(0,7)+"-01";}
export function addMonths(day:string,count:number):string {
  const date=new Date(monthStart(day)+"T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+count);
  return utcDay(date);
}
export const AGENDA_DAYS=30;
export function calendarRange(day:string,view:CalendarView,now=new Date()) {
  const start=view==="Agenda"?(day<utcDay(now)?utcDay(now):day):view==="Month"?weekStart(monthStart(day)):weekStart(day);
  const length=view==="Agenda"?AGENDA_DAYS:view==="Month"?42:7;
  const end=addDays(start,length);
  return {start,end,days:Array.from({length},(_,i)=>addDays(start,i))};
}
export function moveCalendar(day:string,view:CalendarView,direction:number,now=new Date()):string {
  if(view==="Agenda"){
    const today=utcDay(now),start=day<today?today:day;
    const target=addDays(start,direction*AGENDA_DAYS);
    return target<today?today:target;
  }
  return view==="Month"?addMonths(day,direction):addDays(day,direction*7);
}
export type AgendaGroup={day:string;items:CalendarOccurrence[]};
// Agenda is a day-based work list: completed events stay accessible until
// the UTC day ends, so attendance/results can be entered from their cards.
export function agendaGroups(rows:CalendarOccurrence[],start:string,end:string,now=new Date()):AgendaGroup[]{
  const today=utcDay(now),first=start<today?today:start;
  const byDay=new Map<string,CalendarOccurrence[]>();
  const seen=new Set<string>();
  for(const row of rows){
    if(seen.has(row.id))continue;
    seen.add(row.id);
    const startDay=row.starts_at.slice(0,10);
    // Carry a multi-day event into Today once, but not into later days/pages.
    const day=first===today&&startDay<today&&occursOn(row,today)?today:startDay;
    if(day<first||day>=end)continue;
    const items=byDay.get(day)??[];
    items.push(row);byDay.set(day,items);
  }
  const compare=(a:CalendarOccurrence,b:CalendarOccurrence)=>
    Number(a.precision==="minute")-Number(b.precision==="minute")||
    a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id);
  return [...byDay.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([day,items])=>({day,items:items.sort(compare)}));
}
const agendaDate=(day:string)=>new Intl.DateTimeFormat(getLocale(),{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(day+"T00:00Z"));
export function agendaTime(row:CalendarOccurrence,day:string):string|null{
  const continued=row.starts_at.slice(0,10)<day;
  const end=row.ends_at?calendarEndInput(row.ends_at,row.precision):null;
  if(row.precision==="date"){
    // Display the last occupied date, never a fake midnight or "Time not set".
    return end&&(continued||end!==row.starts_at)? t("Ends")+" "+(end===day?t("today"):agendaDate(end)):null;
  }
  const start=row.starts_at.slice(11,16)+" UTC";
  if(!end)return continued?null:start;
  const endDay=end.slice(0,10),endClock=end.slice(11);
  const finish=(endDay===day?"":agendaDate(endDay)+" ")+endClock+" UTC";
  return continued?t("Ends")+" "+finish:start+" · "+t("Ends")+" "+finish;
}
export function occursOn(row:CalendarOccurrence,day:string):boolean {
  const next=addDays(day,1);
  return row.starts_at.slice(0,10)<next && (row.starts_at.slice(0,10)>=day ||
    (!!row.ends_at && row.ends_at>(row.precision==="date"?day:day+"T00:00Z")));
}
export function calendarTime(row:CalendarOccurrence,day:string):string {
  if(row.precision==="date")return t("Time not set");
  if(row.starts_at.slice(0,10)<day)return t("Continues");
  return row.starts_at.slice(11,16)+" UTC";
}


// End timestamps are exclusive internally. Only the end presentation uses the
// game's 24:00 convention; starts, comparisons, recurrence and API payloads do not.
function canonicalEnd(value:string,precision:CalendarOccurrence["precision"]):boolean{
  const pattern=precision==="date"?/^\d{4}-\d{2}-\d{2}$/:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
  if(!pattern.test(value))return false;
  const d=new Date(precision==="date"?value+"T00:00Z":value);
  return Number.isFinite(d.getTime())&&(precision==="date"?d.toISOString().slice(0,10):d.toISOString().slice(0,16)+"Z")===value;
}
export function validCalendarEnd(value:string|null,precision:CalendarOccurrence["precision"]):boolean{
  return value===null||canonicalEnd(value,precision)&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2099;
}
export function calendarEndInput(value:string|null,precision:CalendarOccurrence["precision"]):string{
  if(!value)return "";
  if(!canonicalEnd(value,precision))return value;
  if(precision==="date")return addDays(value,-1);
  if(value.endsWith("T00:00Z"))return addDays(value.slice(0,10),-1)+" 24:00";
  return value.slice(0,10)+" "+value.slice(11,16);
}
export function calendarEndValue(input:string,precision:CalendarOccurrence["precision"]):string|null{
  if(!input)return null;
  if(precision==="date")return canonicalEnd(input,"date")?addDays(input,1):input;
  const match=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(input);
  if(!match||!canonicalEnd(match[1],"date"))return input;
  const value=match[2]==="24:00"?addDays(match[1],1)+"T00:00Z":match[1]+"T"+match[2]+"Z";
  return canonicalEnd(value,"minute")?value:input;
}
export function calendarEndLabel(value:string|null,precision:CalendarOccurrence["precision"]):string{
  if(!value)return t("End time not set");
  if(!canonicalEnd(value,precision))return value;
  const display=calendarEndInput(value,precision);
  return display+(precision==="date"?" 24:00 UTC":" UTC");
}

export function validCalendarDay(value:unknown):value is string {
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2099&&Number.isFinite(Date.parse(value))&&utcDay(new Date(value+"T00:00Z"))===value;
}
export type AgendaSection={kind:"day";group:AgendaGroup;compact:boolean}|{kind:"week";start:string;end:string;groups:AgendaGroup[]};
export function agendaSections(groups:AgendaGroup[],start:string):AgendaSection[]{
  const sections:AgendaSection[]=[];
  for(const group of groups){
    const offset=Math.round((Date.parse(group.day)-Date.parse(start))/86400000);
    if(offset<7){sections.push({kind:"day",group,compact:offset>=2});continue}
    const from=addDays(start,Math.floor(offset/7)*7);
    const existing=sections.find((s):s is Extract<AgendaSection,{kind:"week"}>=>s.kind==="week"&&s.start===from);
    if(existing)existing.groups.push(group);else sections.push({kind:"week",start:from,end:addDays(from,6),groups:[group]});
  }
  return sections;
}
type TimingLabel="Starts in {time}"|"Ends in {time}"|"Scheduled for today"|"Upcoming schedule"|"Scheduled window ended"|"Scheduled now · ends in {time}"|"Start passed · end unknown"|"Cancelled";
export function scheduleTiming(row:CalendarOccurrence,now:Date):{kind:"upcoming"|"ongoing"|"ended"|"unknown"|"cancelled";label:TimingLabel;values?:Record<string,string>}{
  if(row.schedule_status==="cancelled")return {kind:"cancelled",label:"Cancelled"};
  const today=utcDay(now);
  if(row.precision==="date"){
    if(row.starts_at>today)return {kind:"upcoming",label:"Upcoming schedule"};
    if(row.ends_at&&row.ends_at<=today)return {kind:"ended",label:"Scheduled window ended"};
    if(row.starts_at===today||row.ends_at&&row.ends_at>today)return {kind:"unknown",label:"Scheduled for today"};
    return {kind:"unknown",label:"Start passed · end unknown"};
  }
  const time=now.getTime(),start=Date.parse(row.starts_at),end=row.ends_at?Date.parse(row.ends_at):NaN;
  const remaining=(ms:number)=>{const n=Math.max(1,Math.ceil(ms/60000));const f=(value:number,unit:string)=>new Intl.NumberFormat(getLocale(),{style:"unit",unitDisplay:"short",unit}).format(value);if(n>=1440)return [f(Math.floor(n/1440),"day"),Math.floor(n%1440/60)?f(Math.floor(n%1440/60),"hour"):""].filter(Boolean).join(" ");if(n>=60)return [f(Math.floor(n/60),"hour"),n%60?f(n%60,"minute"):""].filter(Boolean).join(" ");return f(n,"minute")};
  if(time<start)return {kind:"upcoming",label:"Starts in {time}",values:{time:remaining(start-time)}};
  if(Number.isFinite(end)&&time>=end)return {kind:"ended",label:"Scheduled window ended"};
  if(Number.isFinite(end))return {kind:"ongoing",label:"Scheduled now · ends in {time}",values:{time:remaining(end-time)}};
  return {kind:"unknown",label:"Start passed · end unknown"};
}
