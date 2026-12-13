import {t,getLocale,translateLabel,loadLocale} from "../lib/i18n";
import {displayEventDay,displayStageName,displayCalendarSession} from "../lib/i18n/errors";
import { useAuth } from "../lib/auth";
import { allowNavigation } from "../lib/navigation-guard";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal, Ellipsis, ChevronRight as OpenIcon } from "lucide-react";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { StateForecastPanel } from "../components/StateForecastPanel";
import type { RotationForecast } from "../lib/state-rotation";
import { GameEventCatalog, EventCatalogSummary, EventDescription } from "../components/GameEventCatalog";
import { gameEventForCalendar } from "../lib/game-event-catalog";
import type {CycleKind} from "../lib/calendar-cycles";
import {cycleTypes} from "../lib/calendar-event-options";
import { CycleEditor, CycleDetails } from "../components/CycleEditor";
import { CalendarEventLink } from "../components/CalendarEventLink";
import {WhiteoutFoundryPlan} from "../components/WhiteoutFoundryPlan";
import {CycleBattleWorkspace} from "../components/CycleBattleWorkspace";
import {OccurrenceEventWorkspace} from "../components/OccurrenceEventWorkspace";
import {FollowScheduleDetails} from "../components/FollowScheduleDetails";
import { EventStageTimeline } from "../components/EventStageTimeline";
import { eventDay, stagesOn } from "../lib/calendar-stages";
import { EventIcon } from "../components/EventIcon";
import { ImportedEventReference } from "../components/ImportedEventReference";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { navigate, useLocation, replaceCurrentLocation } from "../lib/router";
import {gameSearchTitles} from "../lib/i18n/game-terms";

import { api } from "../lib/api";
import { agendaGroups, agendaTime, agendaSections, scheduleTiming, validCalendarDay, calendarEndLabel, calendarRange, calendarTime, moveCalendar, occursOn, utcDay, addDays, type CalendarOccurrence, type CalendarView } from "../lib/calendar";
import { eventLabel, formatDate } from "../lib/format";
import { useGroupContext } from "../lib/group-context";

const views:CalendarView[]=["Agenda","Week","Month"];
type CalendarContext={day:string;view:CalendarView;scope:string;recordFilter:string;showCancelled:boolean;query:string;eventType:string;mobileDay:string;weeks:string[];scrollY:number;scrollX:number};
const contextKey=(id:string)=>"vzn.calendar.context."+id;
function readContext(id:string|undefined):Partial<CalendarContext>{
  try{const x=JSON.parse(sessionStorage.getItem(contextKey(id??""))??"null");return x&&typeof x==="object"?x:{}}catch{return {}}
}
function saveContext(id:string,value:CalendarContext){try{sessionStorage.setItem(contextKey(id),JSON.stringify(value))}catch{/* optional browser-local preference */}}
function calendarView(value:unknown):value is CalendarView{return views.includes(value as CalendarView)}
const mobileQuery="(max-width: 700px)";
function PrepareWhiteoutWorkspace({groupId,id,onSaved}:{groupId:string;id:string;onSaved:()=>void}){
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  return <div>
    <button className="button button--primary" disabled={pending} onClick={async()=>{
      setPending(true);setError("");
      try { await api.prepareWhiteoutWorkspace(groupId,id);onSaved(); }
      catch(e){setError(e instanceof Error?translateLabel(e.message):translateLabel("Unable to load calendar"));}
      finally { setPending(false); }
    }}>{getLocale()==="ru"?"Открыть состав участников":"Open participant roster"}</button>
    {error&&<p role="alert">{error}</p>}
  </div>;
}
function useCompactCalendar(){const [compact,setCompact]=useState(()=>window.matchMedia(mobileQuery).matches);useEffect(()=>{const q=window.matchMedia(mobileQuery),update=()=>setCompact(q.matches);q.addEventListener("change",update);return()=>q.removeEventListener("change",update)},[]);return compact}

const weekday=(day:string)=>new Intl.DateTimeFormat(getLocale(),{weekday:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));
const monthLabel=(day:string)=>new Intl.DateTimeFormat(getLocale(),{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));

export function CalendarPage(){
  const {canEdit,canManage}=useAuth();
  const {selectedGroup,alliances}=useGroupContext();
  const selectedAlliance=alliances.find(a=>a.group_id===selectedGroup?.id&&a.alliance_type==="primary");
  const groupId=selectedGroup?.id;
  const {search}=useLocation();
  const route=new URLSearchParams(search);
  const requested=route.get("occurrence");
  const showCatalog=route.get("tab")==="catalog"&&!requested;
  const compact=useCompactCalendar();
  const [initial]=useState(()=>readContext(groupId));
  const [query,setQuery]=useState(()=>typeof initial.query==="string"?initial.query:"");
  const [,setSearchDictionaryReady]=useState(false);
  useEffect(()=>{if(query.trim())void loadLocale("ru").then(()=>setSearchDictionaryReady(true)).catch(()=>{})},[query]);
  const [eventType,setEventType]=useState(()=>typeof initial.eventType==="string"?initial.eventType:"all");
  const [expandedWeeks,setExpandedWeeks]=useState<string[]>(()=>Array.isArray(initial.weeks)?initial.weeks.filter(validCalendarDay):[]);
  const scroll=useRef({y:typeof initial.scrollY==="number"?initial.scrollY:0,x:typeof initial.scrollX==="number"?initial.scrollX:0});
  const restore=useRef(!requested&&!showCatalog);
  const restoreTarget=useRef<{day:string;view:CalendarView}|null>(null);
  const savedTransition=useRef(false);
  useEffect(()=>{const previous=window.history.scrollRestoration;window.history.scrollRestoration="manual";return()=>{window.history.scrollRestoration=previous}},[]);
  const detailHeading=useRef<HTMLHeadingElement>(null);
  const opener=useRef<{id:string;date:string}|null>(null);
  const [showForecast,setShowForecast]=useState(false);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [moreOpen,setMoreOpen]=useState(false);
  const [workspaceBlocked,setWorkspaceBlocked]=useState(false);
  const [cycleEditor,setCycleEditor]=useState<CycleKind|null>(null);
  const [day,setDay]=useState(()=>{const value=route.get("day");return validCalendarDay(value)?value:validCalendarDay(initial.day)?initial.day:utcDay();});
  const [mobileDay,setMobileDay]=useState(()=>validCalendarDay(initial.mobileDay)?initial.mobileDay:day);
  const [view,setView]=useState<CalendarView>(()=>{const v=route.get("view");return calendarView(v)?v:!route.has("day")&&calendarView(initial.view)?initial.view:compact&&day>=utcDay()?"Agenda":"Week"});
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const refresh=()=>setNow(new Date());
    refresh();
    const timer=window.setInterval(refresh,15000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  const [scope,setScope]=useState(["all","state","alliance"].includes(initial.scope??"")?initial.scope!:"all");
  const [showCancelled,setShowCancelled]=useState(initial.showCancelled===true);
  const [recordFilter,setRecordFilter]=useState(["all","unlinked","published",...(canEdit?["draft"]:[])].includes(initial.recordFilter??"")?initial.recordFilter!:"all");
  const [loaded,setLoaded]=useState<{key:string;items:CalendarOccurrence[];whiteout?:string;stateFeed?:boolean}|null>(null);
  const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
  const [retry,setRetry]=useState(0);
  const [editor,setEditor]=useState<{groupId:string;row:CalendarOccurrence|null;forecast?:RotationForecast;manualType?:string;remove?:boolean}|null>(null);
  const [detail,setDetail]=useState<{groupId:string;row:CalendarOccurrence}|null>(null);
  const {start,end,days}=calendarRange(day,view,requested&&view==="Agenda"?new Date(day+"T00:00Z"):now);
  const key=groupId+"|"+start+"|"+end+"|"+retry;
  useEffect(()=>{
    if(!groupId||!selectedGroup)return;
    const controller=new AbortController();
    api.calendar(groupId,start,end,controller.signal).then(result=>{
      if(!controller.signal.aborted)setLoaded({key,items:result.items,whiteout:(result.whiteout_state??result.whiteout_foundry)?.refreshed_at,stateFeed:!!result.whiteout_state});
    }).catch(error=>{
      if(!controller.signal.aborted)setFailure({key,message:error instanceof Error?error.message:"Unable to load calendar"});
    });
    return ()=>controller.abort();
  },[groupId,start,end,key]);
  const items=loaded?.key===key?loaded.items:null;
  const [routeDate,setRouteDate]=useState<string|null>(()=>validCalendarDay(route.get("at"))?route.get("at"):validCalendarDay(route.get("day"))?route.get("day"):null);
  const previousSearch=useRef(search);
  useLayoutEffect(()=>{
    if(previousSearch.current===search)return;
    const prior=new URLSearchParams(previousSearch.current);
    previousSearch.current=search;
    const p=new URLSearchParams(search),id=p.get("occurrence"),catalog=p.get("tab")==="catalog";
    setDetail(null);setEditor(null);setCycleEditor(null);setShowForecast(false);setMoreOpen(false);
    if(id){const d=p.get("day"),v=p.get("view");if(validCalendarDay(d))setDay(d);if(calendarView(v))setView(v);else if(validCalendarDay(d))setView(compact&&d>=utcDay()?"Agenda":"Week");setRouteDate(validCalendarDay(p.get("at"))?p.get("at"):validCalendarDay(d)?d:null);}
    if(id||catalog){restore.current=false;window.scrollTo(0,0)}
    else {
      restore.current=true;
      if(savedTransition.current){savedTransition.current=false;restoreTarget.current=null;scroll.current={y:0,x:0};opener.current=null}
      else if(prior.has("occurrence")||prior.get("tab")==="catalog"){
        const remembered=readContext(groupId);
        if(validCalendarDay(remembered.day)&&calendarView(remembered.view)){restoreTarget.current={day:remembered.day,view:remembered.view};setDay(remembered.day);setView(remembered.view)}
        if(validCalendarDay(remembered.mobileDay))setMobileDay(remembered.mobileDay);
      }else if(validCalendarDay(p.get("day"))){setDay(p.get("day")!);setMobileDay(p.get("day")!)}
    }
  },[search,compact]);
  useEffect(()=>{
    const row=items?.find(r=>r.id===requested);
    if(row&&groupId&&!editor&&!cycleEditor&&!showForecast)setDetail(current=>current?.groupId===groupId&&current.row===row?current:{groupId,row});
  },[items,groupId,requested,editor,cycleEditor,showForecast]);
  const listMode=!requested&&!showCatalog;
  function remember(){
    if(!groupId||!listMode||restore.current||!items)return;
    scroll.current={y:window.scrollY,x:document.querySelector(".calendar-schedule")?.scrollLeft??0};
    saveContext(groupId,{day,view,scope,recordFilter,showCancelled,query,eventType,mobileDay,weeks:expandedWeeks,scrollY:scroll.current.y,scrollX:scroll.current.x});
  }
  useEffect(()=>{if(!groupId||!listMode)return;remember();const onScroll=()=>remember();window.addEventListener("scroll",onScroll,{passive:true});const schedule=document.querySelector(".calendar-schedule");schedule?.addEventListener("scroll",onScroll,{passive:true});return()=>{window.removeEventListener("scroll",onScroll);schedule?.removeEventListener("scroll",onScroll)}},[groupId,listMode,day,view,scope,recordFilter,showCancelled,query,eventType,mobileDay,expandedWeeks,items]);
  useLayoutEffect(()=>{if(!listMode||!items||!restore.current||restoreTarget.current&&(restoreTarget.current.day!==day||restoreTarget.current.view!==view))return;restore.current=false;restoreTarget.current=null;const y=scroll.current.y,x=scroll.current.x;const target=opener.current;window.scrollTo(0,y);const schedule=document.querySelector(".calendar-schedule");if(schedule)schedule.scrollLeft=x;if(target){Array.from(document.querySelectorAll<HTMLButtonElement>(".calendar-entry")).find(el=>el.dataset.occurrence===target.id&&el.dataset.date===target.date)?.focus({preventScroll:true});opener.current=null}},[listMode,items,view,day]);
  useLayoutEffect(()=>{if(detail&&requested===detail.row.id&&!editor&&!cycleEditor){detailHeading.current?.focus({preventScroll:true})}},[detail?.row.id,requested,editor,cycleEditor]);
  const error=failure?.key===key?failure.message:"";
  const sourceNames = new Map((items??[]).filter(row=>row.event_type.startsWith("whiteout:")).map(row=>[row.event_type,row.source_title]));
  const calendarLabel=(type:string)=>sourceNames.get(type)??eventLabel(type);
  const types=[...new Set((items??[]).map(row=>row.event_type))].sort((a,b)=>calendarLabel(a).localeCompare(calendarLabel(b),getLocale()));
  const term=query.trim().toLocaleLowerCase();
  const visible=(items??[]).filter(row=>(eventType==="all"||row.event_type===eventType)&&(!term||[eventLabel(row.event_type,"en"),eventLabel(row.event_type,"ru"),row.event_type,row.source_title??"",...(gameEventForCalendar(row.event_type)?gameSearchTitles(gameEventForCalendar(row.event_type)!.id,gameEventForCalendar(row.event_type)!.name):[])].some(name=>name.toLocaleLowerCase().includes(term)))&&(showCancelled||row.schedule_status!=="cancelled") &&
    (scope==="all"||(scope==="state"?row.scope==="state":row.scope==="alliance")) &&
    (recordFilter==="all"||(recordFilter==="unlinked"?!row.review:row.review?.publication===recordFilter)));
  const agenda=view==="Agenda"?agendaGroups(visible,start,end,now):[];
  const owner=(row:CalendarOccurrence)=>row.scope==="state"?t("State #")+row.state_id:(alliances.find(a=>a.id===row.alliance_id)?.tag??t("Alliance"))+" · #"+row.state_id;
  const status=(row:CalendarOccurrence)=>row.schedule_status==="cancelled"?t("Cancelled"):row.confidence==="confirmed"?t("Confirmed"):t("Estimated");
  const closeWorkspace=()=>{setShowForecast(false);setDetail(null);setEditor(null);setCycleEditor(null);};
  const changeDay=(next:string)=>{if(next===day||workspaceBlocked||!allowNavigation())return;closeWorkspace();setDay(next);setMobileDay(next);};
  if(!groupId)return <div className="page calendar-page"><EmptyState title={t("No active group")} description={t("Select a group to view its schedule.")}/></div>;
  const selected=detail?.groupId===groupId&&detail.row.id===requested&&!editor&&!cycleEditor?detail.row:null;
  const editing=editor?.groupId===groupId?editor:null;
  const reference=selected?gameEventForCalendar(selected.event_type):undefined;
  const battleCycle=selected?.cycle_id&&["foundry","canyon"].includes(selected.event_type)?selected.cycle_id:null;
  const sharedOccurrence=!!selected&&selected.scope==="alliance"&&(selected.event_type==="bear_trap"&&!!selected.entry_cycle_date||["alliance_mobilization","alliance_championship"].includes(selected.event_type));
  const imported=selected?.source==="whiteoutstats";
  const sharedCard=canEdit&&(!!battleCycle||sharedOccurrence)&&!imported;
  const svsCycle=!!selected?.cycle_id&&selected.event_type.startsWith("svs_");
  const writable=canEdit&&selectedGroup.status==="active"&&alliances.some(a=>a.group_id===groupId&&a.status==="active");
  const filterCount=Number(scope!=="all")+Number(recordFilter!=="all")+Number(showCancelled)+Number(eventType!=="all");
  const saved=(next?:string)=>{setCycleEditor(null);setEditor(null);setDetail(null);if(next){setDay(next);setMobileDay(next);if(view==="Agenda"&&next<utcDay())setView("Week");}if(requested){savedTransition.current=true;replaceCurrentLocation("/calendar")}setRetry(n=>n+1);};
  const openRow=(row:CalendarOccurrence,date:string)=>{if(workspaceBlocked)return;if(!requested){remember();opener.current={id:row.id,date}}const inside=date>=start&&date<end;const anchor=inside?(view==="Agenda"?start:day):date;const nextView=!inside&&view==="Agenda"&&date<utcDay(now)?"Week":view;const target="/calendar?"+new URLSearchParams({day:anchor,view:nextView,occurrence:row.id,at:date});if(requested){if(allowNavigation())replaceCurrentLocation(target)}else navigate(target,{calendarReturn:true});};
  const back=()=>{if(workspaceBlocked)return;if(window.history.state?.calendarReturn)window.history.back();else navigate("/calendar");};
  const openCatalog=()=>{remember();navigate("/calendar?tab=catalog",{calendarReturn:true});};
  const activeMobileDay=days.includes(mobileDay)?mobileDay:days.includes(day)?day:days[0];
  const timing=(row:CalendarOccurrence)=>{const value=scheduleTiming(row,now);if(value.kind==="cancelled")return null;return <small className={"calendar-timing calendar-timing--"+value.kind}>{t(value.label,value.values)}</small>};
  const entry=(row:CalendarOccurrence,date:string,agendaEntry:boolean)=>{
    const dayNumber=(!agendaEntry||date===utcDay(now))?displayEventDay(eventDay(row,date)):null;
    const stage=row.source!=="whiteoutstats"&&date===utcDay(now)?stagesOn(row,date).map(s=>displayStageName(s.name)).join(" / "):"";
    const summary=[translateLabel(row.phase),dayNumber,stage?stage+t(" (est.)"):null,agendaTime(row,date)].filter(Boolean).join(" · ");
    return <button key={row.id} className={"calendar-entry calendar-entry--"+(row.schedule_status==="cancelled"?"cancelled":row.confidence)} title={status(row)} data-occurrence={row.id} data-date={date} disabled={workspaceBlocked} onClick={()=>openRow(row,date)}>
      <EventIcon eventType={row.event_type}/><span className="calendar-entry-copy"><strong>{calendarLabel(row.event_type)}</strong>{agendaEntry?<>{summary&&<small>{summary}</small>}</>:<>{row.phase&&<span>{translateLabel(row.phase)}{row.cycle_id?" · "+t("Linked"):""}</span>}{row.follow_rule_id&&<small>{t("Follows")} {translateLabel(row.follow_parent_label??"")}</small>}{eventDay(row,date)&&<small className="calendar-day-number">{displayEventDay(eventDay(row,date))}</small>}{row.source!=="whiteoutstats"&&stagesOn(row,date).map(stage=><small className="calendar-stage-label" key={stage.id}>{displayStageName(stage.name??"")} · {t("Est.")}</small>)}<small>{calendarTime(row,date)}</small><small>{owner(row)}</small>{row.entry_cycle_date&&<small>{t("Cycle")} {row.entry_cycle_date} · {row.entry_session_key?displayCalendarSession(row.entry_session_key):""}</small>}{row.review&&<small>{t("Record: {publication} · {scope}",{publication:translateLabel(row.review.publication),scope:translateLabel(row.review.scope)})}</small>}</>}<small className="calendar-entry-status">{status(row)}</small>{timing(row)}</span><OpenIcon className="calendar-open-icon" size={14} aria-hidden="true"/>
    </button>;
  };
  const agendaHeading=(date:string)=>date===utcDay(now)?t("Today"):date===addDays(utcDay(now),1)?t("Tomorrow"):weekday(date)+" "+formatDate(date);
  const agendaDay=(group:typeof agenda[number],compactDay=false)=><section key={group.day} className={"calendar-day"+(group.day===utcDay(now)?" calendar-day--today":"")+(compactDay?" calendar-day--compact":"")} aria-label={agendaHeading(group.day)}><h3>{agendaHeading(group.day)}{group.day===utcDay(now)||group.day===addDays(utcDay(now),1)?" · "+formatDate(group.day):""}</h3>{group.items.map(row=>entry(row,group.day,true))}</section>;
  return <div className="page calendar-page">
    {listMode&&<header className="calendar-top"><div><h1>{t("Event Calendar")}</h1><p>{selectedGroup.name} · UTC</p></div>{writable&&<button className="button button--primary" disabled={workspaceBlocked} onClick={()=>{if((editing&&!editing.row)||!allowNavigation())return;closeWorkspace();setEditor({groupId,row:null});}}><Plus size={16}/>{t(loaded?.stateFeed?"Add Bear Trap":"Add event")}</button>}</header>}
    {!requested&&<nav className="calendar-destination-tabs" aria-label={t("Event sections")}><button className={"button "+(listMode?"button--primary":"button--quiet")} aria-current={listMode?"page":undefined} onClick={()=>{if(!listMode)back()}}>{t("Calendar")}</button><button className={"button "+(showCatalog?"button--primary":"button--quiet")} aria-current={showCatalog?"page":undefined} disabled={workspaceBlocked} onClick={()=>{if(!showCatalog)openCatalog()}}>{t("Game event catalog")}</button><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{remember();navigate("/events")}}>{t("Event history")}</button></nav>}
    {listMode&&<div className="calendar-compact-nav">
      <div className="calendar-date-row"><button className="icon-button" aria-label={t("Previous period")} disabled={workspaceBlocked||view==="Agenda"&&start<=utcDay(now)} onClick={()=>changeDay(moveCalendar(day,view,-1,now))}><ChevronLeft/></button><h2 className="calendar-period">{view==="Month"?monthLabel(day):formatDate(start)+" – "+formatDate(addDays(end,-1))}</h2><button className="icon-button" aria-label={t("Next period")} disabled={workspaceBlocked} onClick={()=>changeDay(moveCalendar(day,view,1,now))}><ChevronRight/></button><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>changeDay(utcDay())}>{t("Today")}</button></div>
      <div className="calendar-view-row">
      <div className="calendar-controls" aria-label={t("Calendar view")}>{views.map(mode=><button key={mode} className={"button "+(view===mode?"button--primary":"button--quiet")} aria-pressed={view===mode} disabled={workspaceBlocked} onClick={()=>{if(mode===view||!allowNavigation())return;closeWorkspace();if(mode==="Agenda"&&day<utcDay()){setNow(new Date());setDay(utcDay());setMobileDay(utcDay());}setView(mode);}}>{translateLabel(mode)}</button>)}</div>
        <div className="calendar-utility"><button className="icon-button" aria-label={t("Filters")} aria-expanded={filtersOpen} title={t("Filters")} onClick={()=>setFiltersOpen(v=>!v)}><SlidersHorizontal size={18}/>{filterCount>0&&<small>{filterCount}</small>}</button>{canManage&&<button className="icon-button" aria-label={t("More calendar options")} aria-expanded={moreOpen} title={t("More calendar options")} onClick={()=>setMoreOpen(v=>!v)}><Ellipsis size={20}/></button>}</div>
      </div>
      {moreOpen&&<div className="calendar-more">{canManage&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;closeWorkspace();setMoreOpen(false);setShowForecast(true);}}>{t("State progression & forecast")}</button>}</div>}
      <label className="calendar-search">{t("Search calendar events")}<input type="search" value={query} disabled={workspaceBlocked} onChange={e=>{if(allowNavigation()){closeWorkspace();setQuery(e.target.value)}}} placeholder={t("Search events")}/></label>
      {filtersOpen&&<div className="calendar-filter-panel">
      <label className="select-control">{t("Event type")}<select aria-label={t("Event type")} disabled={workspaceBlocked} value={eventType} onChange={e=>{if(allowNavigation()){closeWorkspace();setEventType(e.target.value)}}}><option value="all">{t("All events")}</option>{[...new Set([...types,...(eventType==="all"?[]:[eventType])])].map(type=><option key={type} value={type}>{calendarLabel(type)}</option>)}</select></label>
      <label className="select-control">{t("Scope")}<select aria-label={t("Scope")} disabled={workspaceBlocked} value={scope} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setScope(e.target.value);}}><option value="all">{t("All events")}</option><option value="alliance">{t("Alliance events and Bear hosts")}</option><option value="state">{t("State events")}</option></select></label>
      <label className="select-control">{t("Actual record")}<select aria-label={t("Actual record")} disabled={workspaceBlocked} value={recordFilter} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setRecordFilter(e.target.value);}}><option value="all">{t("All record statuses")}</option><option value="unlinked">{t("No linked record")}</option>{canEdit&&<option value="draft">{t("Draft records")}</option>}<option value="published">{t("Published records")}</option></select></label>
      <label className="calendar-checkbox"><input type="checkbox" disabled={workspaceBlocked} checked={showCancelled} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setShowCancelled(e.target.checked);}}/>{t("Show cancelled")}</label>
      </div>}
      {(filterCount>0||term)&&<button className="button button--quiet calendar-clear-filters" disabled={workspaceBlocked} onClick={()=>{if(allowNavigation()){closeWorkspace();setQuery("");setEventType("all");setScope("all");setRecordFilter("all");setShowCancelled(false)}}}>{t("Clear filters")}</button>}
    </div>}
    {showForecast&&<StateForecastPanel key={groupId} groupId={groupId} preferredState={selectedAlliance?.state_id} writable={writable&&!loaded?.stateFeed} onClose={()=>setShowForecast(false)} onReview={forecast=>{if(!allowNavigation())return;closeWorkspace();setEditor({groupId,row:null,forecast});}}/>}
    {showCatalog&&<GameEventCatalog onClose={back}/>}
    {requested&&!selected&&!editing&&!cycleEditor&&<section className="data-panel calendar-detail"><button className="button button--quiet" onClick={back}>{t("Back to calendar")}</button>{error?<ErrorState message={error} action={<button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>{t("Retry")}</button>}/>:!items||items.some(r=>r.id===requested)?<LoadingState label={t("Loading schedule")}/>:<EmptyState title={t("Calendar occurrence not found")} description={t("This event is no longer available in the selected calendar period.")}/>}</section>}
    {cycleEditor&&writable&&<CycleEditor key={groupId+cycleEditor} initialKind={cycleEditor} groupId={groupId} alliances={alliances} preferred={selectedAlliance?.id} day={day} onEvent={type=>{if(!allowNavigation())return;closeWorkspace();if(cycleTypes[type])setCycleEditor(cycleTypes[type]);else setEditor({groupId,row:null,manualType:type});}} onAdvanced={type=>{closeWorkspace();setEditor({groupId,row:null,manualType:type});}} onClose={()=>setCycleEditor(null)} onSaved={saved}/>}
    {editing&&writable&&<ScheduleEditor key={groupId+(editing.row?.id??"new")} groupId={groupId} alliances={alliances} preferred={selectedAlliance?.id} day={day} row={editing.row} remove={editing.remove} bearOnly={!!loaded?.stateFeed&&!editing.row} forecast={editing.forecast} manualType={editing.manualType} onCycle={kind=>{if(!allowNavigation())return;closeWorkspace();setCycleEditor(kind);}} onClose={()=>setEditor(null)} onSaved={saved}/>}
    {selected&&imported&&<section className="data-panel calendar-detail calendar-battle-card" aria-label={selected.event_type==="foundry"?t("Foundry · WhiteoutStats"):calendarLabel(selected.event_type)+" · WhiteoutStats"}>
      <div className="calendar-controls"><EventIcon eventType={selected.event_type}/><h2 ref={detailHeading} tabIndex={-1}>{calendarLabel(selected.event_type)}</h2><button className="button button--quiet" disabled={workspaceBlocked} onClick={back}>{t("Back to calendar")}</button></div>
      <p>{owner(selected)} · WhiteoutStats</p>
      <p>{formatDate(selected.starts_at)} · {selected.starts_at.slice(11,16)} UTC — {selected.ends_at&&calendarEndLabel(selected.ends_at,selected.precision)}</p>
      {selected.source_changed&&<p role="status">{t("The state window changed. Saved legion times and records were not moved.")}</p>}
      {canEdit&&battleCycle&&<CycleBattleWorkspace key={battleCycle} groupId={groupId} cycleId={battleCycle} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>}
      {writable&&battleCycle&&<details><summary>{t("Schedule settings")}</summary><CycleDetails key={battleCycle+":"+retry} groupId={groupId} cycleId={battleCycle} writable={writable&&!workspaceBlocked} onChanged={()=>setRetry(n=>n+1)} onSelect={row=>{if(!workspaceBlocked&&allowNavigation()){closeWorkspace();setEditor({groupId,row});}}}/></details>}
      {canEdit&&selected.native_occurrence_id&&<OccurrenceEventWorkspace key={selected.native_occurrence_id} groupId={groupId} occurrenceId={selected.native_occurrence_id} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>}
      {writable&&!selected.native_occurrence_id&&["alliance_championship","alliance_mobilization"].includes(selected.event_type)&&<PrepareWhiteoutWorkspace key={selected.id} groupId={groupId} id={selected.id} onSaved={()=>setRetry(n=>n+1)}/>}
      {writable&&!battleCycle&&["foundry","canyon"].includes(selected.event_type)&&<WhiteoutFoundryPlan key={selected.id} groupId={groupId} row={selected} onSaved={()=>setRetry(n=>n+1)}/>}
      <ImportedEventReference eventType={selected.event_type}/>
    </section>}
    {selected&&sharedCard&&<section className="data-panel calendar-detail calendar-battle-card" aria-label={t(battleCycle?"Battle event":"Alliance event")}>
      <div className="calendar-controls"><EventIcon eventType={selected.event_type}/><h2 ref={detailHeading} tabIndex={-1}>{eventLabel(selected.event_type)}</h2><button className="button button--quiet" disabled={workspaceBlocked} onClick={back}>{t("Back to calendar")}</button></div>
      <p>{owner(selected)} · {status(selected)} · {formatDate(selected.starts_at)}{selected.precision==="minute"?" · "+selected.starts_at.slice(11,16)+" UTC":""}</p>{timing(selected)}{reference&&<EventDescription event={reference}/>}
      {reference&&<details><summary>{t("Game reference")}</summary><EventCatalogSummary event={reference} showDescription={false}/></details>}
      {battleCycle?<CycleBattleWorkspace key={battleCycle} groupId={groupId} cycleId={battleCycle} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>:<OccurrenceEventWorkspace key={selected.id} groupId={groupId} occurrenceId={selected.id} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>}
      <details className="calendar-battle-settings"><summary>{t("Schedule settings")}</summary>
        <p>{t("Selected phase: {phase} · {date} · {status}",{phase:translateLabel(selected.phase),date:formatDate(selected.starts_at),status:status(selected)})}</p>
        {battleCycle&&writable&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;const current=loaded?.items.find(r=>r.id===selected.id);closeWorkspace();setEditor({groupId,row:current??selected});}}>{t("Edit schedule")}</button>}
        {battleCycle?<CycleDetails key={battleCycle+":"+retry} groupId={groupId} cycleId={battleCycle} writable={writable&&!workspaceBlocked} onChanged={saved} onSelect={row=>{if(writable&&!workspaceBlocked&&allowNavigation()){closeWorkspace();setEditor({groupId,row});}}}/>:writable&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;const current=loaded?.items.find(r=>r.id===selected.id);closeWorkspace();setEditor({groupId,row:current??selected});}}>{t("Edit schedule")}</button>}
      </details>
    </section>}
    {listMode&&loaded?.key===key&&loaded?.whiteout&&<p>{loaded.stateFeed?"WhiteoutStats · "+loaded.whiteout.slice(0,16)+" UTC":t("Foundry schedule updated: {time} UTC",{time:loaded.whiteout.slice(0,16)})}</p>}
    {listMode&&!error&&items&&view!=="Agenda"&&!compact&&<p className="calendar-scroll-hint">{t("Scroll sideways to view the full {view}.",{view:getLocale()==="en"?view.toLowerCase():translateLabel(view)})}</p>}
    {listMode&&(error?<ErrorState message={error} action={<button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>{t("Retry")}</button>}/>:!items?<LoadingState label={t("Loading schedule")}/>:
    <section className={"data-panel calendar-schedule calendar-schedule--"+view.toLowerCase()+(compact?" calendar-schedule--compact":"")} aria-label={t("{view} schedule",{view:translateLabel(view)})} tabIndex={view==="Agenda"?undefined:0}>
      {view!=="Agenda"&&<div className="calendar-weekdays" aria-hidden="true">{(["Mon","Tue","Wed","Thu","Fri","Sat","Sun"] as const).map(d=><span key={d}>{t(d)}</span>)}</div>}
      {view==="Agenda"?<div className="calendar-days">
        {agenda.length?agendaSections(agenda,start).map(section=>section.kind==="day"?agendaDay(section.group,section.compact):<section key={section.start} className="calendar-agenda-week"><button className="button button--quiet calendar-week-toggle" aria-expanded={!!term||expandedWeeks.includes(section.start)} onClick={()=>setExpandedWeeks(old=>old.includes(section.start)?old.filter(x=>x!==section.start):[...old,section.start])}>{t("{start} – {end} · {count} events",{start:formatDate(section.start),end:formatDate(section.end),count:section.groups.reduce((n,g)=>n+g.items.length,0)})}<OpenIcon size={16}/></button>{(!!term||expandedWeeks.includes(section.start))&&section.groups.map(g=>agendaDay(g,true))}</section>):<p className="calendar-agenda-empty">{t("No scheduled events in this period.")}</p>}
      </div>:compact&&view==="Month"?<>
        <div className="calendar-mobile-grid">{days.map(date=>{const count=visible.filter(row=>occursOn(row,date)).length;return <button key={date} className={"calendar-mobile-day"+(date.slice(0,7)!==day.slice(0,7)?" calendar-mobile-day--outside":"")} aria-label={t("{date} · {count} events",{date:formatDate(date),count})} aria-pressed={date===activeMobileDay} aria-current={date===utcDay(now)?"date":undefined} disabled={workspaceBlocked} onClick={()=>{if(allowNavigation()){closeWorkspace();setMobileDay(date)}}}><span>{Number(date.slice(8))}</span>{count>0&&<small>{count}</small>}</button>})}</div>
        <section className="calendar-mobile-events" aria-label={formatDate(activeMobileDay)}><h3>{weekday(activeMobileDay)} · {formatDate(activeMobileDay)}</h3>{visible.filter(row=>occursOn(row,activeMobileDay)).map(row=>entry(row,activeMobileDay,true))}{!visible.some(row=>occursOn(row,activeMobileDay))&&<p className="calendar-agenda-empty">{t("No scheduled events")}</p>}</section>
      </>:<div className="calendar-days">{days.map(date=>{const events=visible.filter(row=>occursOn(row,date));return <section key={date} className={"calendar-day"+(view==="Month"&&date.slice(0,7)!==day.slice(0,7)?" calendar-day--outside":"")+(date===utcDay(now)?" calendar-day--today":"")} aria-label={formatDate(date)}>
        <h3>{view==="Month"?Number(date.slice(8)):weekday(date)+" "+formatDate(date)}</h3>{events.map(row=>entry(row,date,false))}{!events.length&&view!=="Month"&&<small className="calendar-empty">{t("No scheduled events")}</small>}
      </section>})}</div>}
    </section>)}
    {selected&&!sharedCard&&!imported&&<section className="data-panel calendar-detail" aria-label={t("Schedule details")}>
      <div className="calendar-controls"><EventIcon eventType={selected.event_type}/><h2 ref={detailHeading} tabIndex={-1}>{svsCycle?t("State of Power (SvS)"):eventLabel(selected.event_type)}</h2><button className="button button--quiet" disabled={workspaceBlocked} onClick={back}>{t("Back to calendar")}</button></div>
      <p>{owner(selected)} · {status(selected)}{selected.phase?" · "+translateLabel(selected.phase):""}</p>
      <p>{formatDate(selected.starts_at)}{selected.precision==="minute"?" · "+calendarTime(selected,selected.starts_at.slice(0,10)):""}{selected.ends_at?" — until "+calendarEndLabel(selected.ends_at,selected.precision):""}</p>
      {timing(selected)}{reference&&<EventDescription event={reference}/>}
      {canEdit&&selected.follow_rule_id?<FollowScheduleDetails key={selected.id} groupId={groupId} row={selected} writable={writable&&!workspaceBlocked} onStopped={()=>saved()}/>:writable&&<div className="calendar-controls"><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;setCycleEditor(null);setEditor({groupId,row:selected});setDetail(null);}}>{t("Edit schedule")}</button>
      {selected.schedule_status==="scheduled"&&selected.starts_at.slice(0,10)>=utcDay(now)&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;setEditor({groupId,row:selected,remove:true});setDetail(null);}}>{t("Remove from schedule")}</button>}</div>}
      {canEdit&&selected.cycle_id&&<CycleDetails key={selected.id} groupId={groupId} cycleId={selected.cycle_id} writable={writable&&!workspaceBlocked} onChanged={saved} onSelect={row=>{if(row.id!==selected.id&&!workspaceBlocked)openRow(row,row.starts_at.slice(0,10));}}/>}
      {canEdit&&selected.scope==="alliance"&&["bear_trap","foundry","canyon"].includes(selected.event_type)&&<details><summary>{t("Advanced event data")}</summary><CalendarEventLink key={selected.id} groupId={groupId} row={selected} writable={writable} workspaceBlocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRevision={revision=>{setDetail(current=>current?.groupId===groupId&&current.row.id===selected.id?{groupId,row:{...current.row,revision}}:current);setRetry(n=>n+1);}}/></details>}
      {!canEdit&&selected.review?.event_id&&<button className="button button--secondary" onClick={()=>navigate("/events/"+encodeURIComponent(selected.review!.event_id!))}>{t("View published results")}</button>}
       <EventStageTimeline key={selected.id+":"+routeDate} row={selected} date={routeDate&&occursOn(selected,routeDate)?routeDate:selected.starts_at.slice(0,10)}/>
      {reference&&<details><summary>{t("Game reference")}</summary><EventCatalogSummary event={reference} showDescription={false}/></details>}
      {selected.rolling_status&&<p role="status">{t(selected.rolling_status==="active"?"Automatic renewal · 60-day forecast":selected.rolling_status==="conflict"?"Automatic renewal paused: a matching scheduled or cancelled date already exists. Review the calendar before creating a replacement series.":"Automatic renewal stopped")}</p>}
      <p>{t("Source: {source}",{source:t(selected.source==="manual"?"Manual schedule":"Recurring forecast")})}{selected.series_id?" · "+t("Recurring series"):""}</p>
    </section>}
  </div>;
}
