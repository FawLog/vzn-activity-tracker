import {t,getLocale,translateLabel} from "../lib/i18n";
import {displayEventDay,displayStageName,displayCalendarSession} from "../lib/i18n/errors";
import { useAuth } from "../lib/auth";
import { allowNavigation } from "../lib/navigation-guard";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal, Ellipsis } from "lucide-react";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { StateForecastPanel } from "../components/StateForecastPanel";
import type { RotationForecast } from "../lib/state-rotation";
import { GameEventCatalog, EventCatalogSummary } from "../components/GameEventCatalog";
import { gameEventForCalendar } from "../lib/game-event-catalog";
import type {CycleKind} from "../lib/calendar-cycles";
import {cycleTypes} from "../lib/calendar-event-options";
import { CycleEditor, CycleDetails } from "../components/CycleEditor";
import { CalendarEventLink } from "../components/CalendarEventLink";
import {CycleBattleWorkspace} from "../components/CycleBattleWorkspace";
import {OccurrenceEventWorkspace} from "../components/OccurrenceEventWorkspace";
import {FollowScheduleDetails} from "../components/FollowScheduleDetails";
import { EventStageTimeline } from "../components/EventStageTimeline";
import { eventDay, stagesOn } from "../lib/calendar-stages";
import { EventIcon } from "../components/EventIcon";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { navigate } from "../lib/router";

import { api } from "../lib/api";
import { agendaGroups, agendaTime, calendarEndLabel, calendarRange, calendarTime, moveCalendar, occursOn, utcDay, addDays, type CalendarOccurrence, type CalendarView } from "../lib/calendar";
import { eventLabel, formatDate } from "../lib/format";
import { useGroupContext } from "../lib/group-context";

const views:CalendarView[]=["Agenda","Week","Month"];
const weekday=(day:string)=>new Intl.DateTimeFormat(getLocale(),{weekday:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));
const monthLabel=(day:string)=>new Intl.DateTimeFormat(getLocale(),{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));

export function CalendarPage(){
  const {canEdit,canManage}=useAuth();
  const {selectedGroup,alliances}=useGroupContext();
  const selectedAlliance=alliances.find(a=>a.group_id===selectedGroup?.id&&a.alliance_type==="primary");
  const groupId=selectedGroup?.id;
  const [showCatalog,setShowCatalog]=useState(false);
  const [showForecast,setShowForecast]=useState(false);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [moreOpen,setMoreOpen]=useState(false);
  const [workspaceBlocked,setWorkspaceBlocked]=useState(false);
  const [cycleEditor,setCycleEditor]=useState<CycleKind|null>(null);
  const [day,setDay]=useState(()=>{const value=new URLSearchParams(window.location.search).get("day");return value&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+"T00:00Z").toISOString().slice(0,10)===value&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2099?value:utcDay();});
  const [view,setView]=useState<CalendarView>(()=>window.matchMedia("(max-width: 700px)").matches&&day>=utcDay()?"Agenda":"Week");
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    if(view!=="Agenda")return;
    const refresh=()=>setNow(new Date());
    refresh();
    const timer=window.setInterval(refresh,15000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[view]);
  const [scope,setScope]=useState("all");
  const [showCancelled,setShowCancelled]=useState(false);
  const [recordFilter,setRecordFilter]=useState("all");
  const [loaded,setLoaded]=useState<{key:string;items:CalendarOccurrence[]}|null>(null);
  const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
  const [retry,setRetry]=useState(0);
  const [editor,setEditor]=useState<{groupId:string;row:CalendarOccurrence|null;forecast?:RotationForecast;manualType?:string}|null>(null);
  const [detail,setDetail]=useState<{groupId:string;row:CalendarOccurrence}|null>(null);
  const {start,end,days}=calendarRange(day,view,now);
  const key=groupId+"|"+start+"|"+end+"|"+retry;
  useEffect(()=>{
    if(!groupId||!selectedGroup)return;
    const controller=new AbortController();
    api.calendar(groupId,start,end,controller.signal).then(result=>{
      if(!controller.signal.aborted)setLoaded({key,items:result.items});
    }).catch(error=>{
      if(!controller.signal.aborted)setFailure({key,message:error instanceof Error?error.message:"Unable to load calendar"});
    });
    return ()=>controller.abort();
  },[groupId,start,end,key]);
  const items=loaded?.key===key?loaded.items:null;
  const [pendingOccurrence,setPendingOccurrence]=useState(()=>new URLSearchParams(window.location.search).get("occurrence"));
  useEffect(()=>{const row=items?.find(r=>r.id===pendingOccurrence);if(row&&groupId&&!editor&&!cycleEditor&&!detail&&!showForecast){setDetail({groupId,row});setPendingOccurrence(null);}},[items,groupId,pendingOccurrence,editor,cycleEditor,detail,showForecast]);
  const error=failure?.key===key?failure.message:"";
  const visible=(items??[]).filter(row=>(showCancelled||row.schedule_status!=="cancelled") &&
    (scope==="all"||(scope==="state"?row.scope==="state":row.scope==="alliance")) &&
    (recordFilter==="all"||(recordFilter==="unlinked"?!row.review:row.review?.publication===recordFilter)));
  const agenda=view==="Agenda"?agendaGroups(visible,start,end,now):[];
  const owner=(row:CalendarOccurrence)=>row.scope==="state"?t("State #")+row.state_id:(alliances.find(a=>a.id===row.alliance_id)?.tag??t("Alliance"))+" · #"+row.state_id;
  const status=(row:CalendarOccurrence)=>row.schedule_status==="cancelled"?t("Cancelled"):row.confidence==="confirmed"?t("Confirmed"):t("Estimated");
  const closeWorkspace=()=>{setShowForecast(false);setDetail(null);setEditor(null);setCycleEditor(null);setPendingOccurrence(null);};
  const changeDay=(next:string)=>{if(next===day||workspaceBlocked||!allowNavigation())return;closeWorkspace();setDay(next);};
  if(!groupId)return <div className="page calendar-page"><EmptyState title={t("No active group")} description={t("Select a group to view its schedule.")}/></div>;
  const selected=detail?.groupId===groupId?detail.row:null;
  const editing=editor?.groupId===groupId?editor:null;
  const reference=selected?gameEventForCalendar(selected.event_type):undefined;
  const battleCycle=selected?.cycle_id&&["foundry","canyon"].includes(selected.event_type)?selected.cycle_id:null;
  const sharedOccurrence=!!selected&&selected.scope==="alliance"&&(selected.event_type==="bear_trap"&&!!selected.entry_cycle_date||["alliance_mobilization","alliance_championship"].includes(selected.event_type));
  const sharedCard=canEdit&&(!!battleCycle||sharedOccurrence);
  const svsCycle=!!selected?.cycle_id&&selected.event_type.startsWith("svs_");
  const writable=canEdit&&selectedGroup.status==="active"&&alliances.some(a=>a.group_id===groupId&&a.status==="active");
  const filterCount=Number(scope!=="all")+Number(recordFilter!=="all")+Number(showCancelled);
  const saved=(next?:string)=>{setCycleEditor(null);setEditor(null);setDetail(null);if(next){setDay(next);if(view==="Agenda"&&next<utcDay())setView("Week");}setScope("all");setRecordFilter("all");setRetry(n=>n+1);};
  const openRow=(row:CalendarOccurrence)=>{if(selected?.id===row.id)return;if(allowNavigation()){closeWorkspace();setDetail({groupId,row});}};
  const eventName=(row:CalendarOccurrence)=>eventLabel(row.event_type);
  const agendaHeading=(date:string)=>date===utcDay(now)?t("Today"):date===addDays(utcDay(now),1)?t("Tomorrow"):weekday(date)+" "+formatDate(date);
  return <div className="page calendar-page">
    <header className="calendar-top"><div><h1>{t("Event Calendar")}</h1><p>{selectedGroup.name} · UTC</p></div>{writable&&<button className="button button--primary" disabled={workspaceBlocked} onClick={()=>{if((editing&&!editing.row)||!allowNavigation())return;closeWorkspace();setEditor({groupId,row:null});}}><Plus size={16}/>{t("Add event")}</button>}</header>
    <div className="calendar-compact-nav">
      <div className="calendar-date-row"><button className="icon-button" aria-label={t("Previous period")} disabled={workspaceBlocked||view==="Agenda"&&start<=utcDay(now)} onClick={()=>changeDay(moveCalendar(day,view,-1,now))}><ChevronLeft/></button><h2 className="calendar-period">{view==="Month"?monthLabel(day):formatDate(start)+" – "+formatDate(addDays(end,-1))}</h2><button className="icon-button" aria-label={t("Next period")} disabled={workspaceBlocked} onClick={()=>changeDay(moveCalendar(day,view,1,now))}><ChevronRight/></button><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>changeDay(utcDay())}>{t("Today")}</button></div>
      <div className="calendar-view-row">
      <div className="calendar-controls" aria-label={t("Calendar view")}>{views.map(mode=><button key={mode} className={"button "+(view===mode?"button--primary":"button--quiet")} aria-pressed={view===mode} disabled={workspaceBlocked} onClick={()=>{if(mode===view||!allowNavigation())return;closeWorkspace();if(mode==="Agenda"){setNow(new Date());setDay(utcDay());}setView(mode);}}>{translateLabel(mode)}</button>)}</div>
        <div className="calendar-utility"><button className="icon-button" aria-label={t("Filters")} aria-expanded={filtersOpen} title={t("Filters")} onClick={()=>setFiltersOpen(v=>!v)}><SlidersHorizontal size={18}/>{filterCount>0&&<small>{filterCount}</small>}</button><button className="icon-button" aria-label={t("More calendar options")} aria-expanded={moreOpen} title={t("More calendar options")} onClick={()=>setMoreOpen(v=>!v)}><Ellipsis size={20}/></button></div>
      </div>
      {moreOpen&&<div className="calendar-more"><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>navigate("/events")}>{t("Event history")}</button><button className="button button--quiet" aria-expanded={showCatalog} onClick={()=>{setShowCatalog(v=>!v);setMoreOpen(false);}}>{t("Game event catalog")}</button>{canManage&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;closeWorkspace();setShowCatalog(false);setMoreOpen(false);setShowForecast(true);}}>{t("State progression & forecast")}</button>}</div>}
      {filtersOpen&&<div className="calendar-filter-panel">
      <label className="select-control">{t("Scope")}<select disabled={workspaceBlocked} value={scope} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setScope(e.target.value);}}><option value="all">{t("All events")}</option><option value="alliance">{t("Alliance events and Bear hosts")}</option><option value="state">{t("State events")}</option></select></label>
      <label className="select-control">{t("Actual record")}<select disabled={workspaceBlocked} value={recordFilter} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setRecordFilter(e.target.value);}}><option value="all">{t("All record statuses")}</option><option value="unlinked">{t("No linked record")}</option>{canEdit&&<option value="draft">{t("Draft records")}</option>}<option value="published">{t("Published records")}</option></select></label>
      <label className="calendar-checkbox"><input type="checkbox" disabled={workspaceBlocked} checked={showCancelled} onChange={e=>{if(!allowNavigation())return;closeWorkspace();setShowCancelled(e.target.checked);}}/>{t("Show cancelled")}</label>
      </div>}
    </div>
    {showForecast&&<StateForecastPanel key={groupId} groupId={groupId} preferredState={selectedAlliance?.state_id} writable={writable} onClose={()=>setShowForecast(false)} onReview={forecast=>{if(!allowNavigation())return;closeWorkspace();setEditor({groupId,row:null,forecast});}}/>}
    {showCatalog&&<GameEventCatalog onClose={()=>setShowCatalog(false)}/>}
    {cycleEditor&&writable&&<CycleEditor key={groupId+cycleEditor} initialKind={cycleEditor} groupId={groupId} alliances={alliances} preferred={selectedAlliance?.id} day={day} onEvent={type=>{if(!allowNavigation())return;closeWorkspace();if(cycleTypes[type])setCycleEditor(cycleTypes[type]);else setEditor({groupId,row:null,manualType:type});}} onAdvanced={type=>{closeWorkspace();setEditor({groupId,row:null,manualType:type});}} onClose={()=>setCycleEditor(null)} onSaved={saved}/>}
    {editing&&writable&&<ScheduleEditor key={groupId+(editing.row?.id??"new")} groupId={groupId} alliances={alliances} preferred={selectedAlliance?.id} day={day} row={editing.row} forecast={editing.forecast} manualType={editing.manualType} onCycle={kind=>{if(!allowNavigation())return;closeWorkspace();setCycleEditor(kind);}} onClose={()=>setEditor(null)} onSaved={saved}/>} 
    {selected&&sharedCard&&<section className="data-panel calendar-detail calendar-battle-card" aria-label={t(battleCycle?"Battle event":"Alliance event")}>
      <div className="calendar-controls"><EventIcon eventType={selected.event_type}/><h2>{eventLabel(selected.event_type)}</h2><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(allowNavigation())setDetail(null);}}>{t("Back to calendar")}</button></div>
      <p>{owner(selected)}</p>
      {battleCycle?<CycleBattleWorkspace key={battleCycle} groupId={groupId} cycleId={battleCycle} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>:<OccurrenceEventWorkspace key={selected.id} groupId={groupId} occurrenceId={selected.id} writable={writable} blocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRefresh={()=>setRetry(n=>n+1)}/>}
      <details className="calendar-battle-settings"><summary>{t("Schedule settings")}</summary>
        <p>{t("Selected phase: {phase} · {date} · {status}",{phase:translateLabel(selected.phase),date:formatDate(selected.starts_at),status:status(selected)})}</p>
        {battleCycle&&writable&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;const current=loaded?.items.find(r=>r.id===selected.id);closeWorkspace();setEditor({groupId,row:current??selected});}}>{t("Edit schedule")}</button>}
        {battleCycle?<CycleDetails key={battleCycle+":"+retry} groupId={groupId} cycleId={battleCycle} writable={writable&&!workspaceBlocked} onChanged={saved} onSelect={row=>{if(writable&&!workspaceBlocked&&allowNavigation()){closeWorkspace();setEditor({groupId,row});}}}/>:writable&&<button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;const current=loaded?.items.find(r=>r.id===selected.id);closeWorkspace();setEditor({groupId,row:current??selected});}}>{t("Edit schedule")}</button>}
        {reference&&<details><summary>{t("Game reference")}</summary><EventCatalogSummary event={reference}/></details>}
      </details>
    </section>}
    {!sharedCard&&!error&&items&&view!=="Agenda"&&<p className="calendar-scroll-hint">{t("Scroll sideways to view the full {view}.",{view:getLocale()==="en"?view.toLowerCase():translateLabel(view)})}</p>}
    {!sharedCard&&(error?<ErrorState message={error} action={<button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>{t("Retry")}</button>}/>:!items?<LoadingState label={t("Loading schedule")}/>:
    <section className={"data-panel calendar-schedule calendar-schedule--"+view.toLowerCase()} aria-label={t("{view} schedule",{view:translateLabel(view)})} tabIndex={view==="Agenda"?undefined:0}>
      {view!=="Agenda"&&<div className="calendar-weekdays" aria-hidden="true">{(["Mon","Tue","Wed","Thu","Fri","Sat","Sun"] as const).map(d=><span key={d}>{t(d)}</span>)}</div>}
      {view==="Agenda"?<div className="calendar-days">
        {agenda.length?agenda.map(group=><section key={group.day} className={"calendar-day"+(group.day===utcDay(now)?" calendar-day--today":"")} aria-label={agendaHeading(group.day)}>
          <h3>{agendaHeading(group.day)}{group.day===utcDay(now)||group.day===addDays(utcDay(now),1)?" · "+formatDate(group.day):""}</h3>
          {group.items.map(row=>{
            const dayNumber=group.day===utcDay(now)?displayEventDay(eventDay(row,group.day)):null;
            const stage=group.day===utcDay(now)?stagesOn(row,group.day).map(s=>displayStageName(s.name)).join(" / "):"";
            const summary=[translateLabel(row.phase),dayNumber,stage?stage+t(" (est.)"):null,agendaTime(row,group.day)].filter(Boolean).join(" · ");
            return <button key={row.id} className={"calendar-entry calendar-entry--"+(row.schedule_status==="cancelled"?"cancelled":row.confidence)} title={status(row)} data-selected={selected?.id===row.id||undefined} disabled={workspaceBlocked} onClick={()=>openRow(row)}>
              <EventIcon eventType={row.event_type}/><span className="calendar-entry-copy"><strong>{eventName(row)}</strong>{summary&&<small>{summary}</small>}<small className="calendar-entry-status">{status(row)}</small></span>
            </button>;
          })}
        </section>):<p className="calendar-agenda-empty">{t("No scheduled events in this period.")}</p>}
      </div>:<div className="calendar-days">{days.map(date=>{
        const events=visible.filter(row=>occursOn(row,date));
        return <section key={date} className={"calendar-day"+(view==="Month"&&date.slice(0,7)!==day.slice(0,7)?" calendar-day--outside":"")+(date===utcDay()?" calendar-day--today":"")} aria-label={formatDate(date)}>
          <h3>{view==="Month"?Number(date.slice(8)):weekday(date)+" "+formatDate(date)}</h3>
          {events.map(row=><button key={row.id} className={"calendar-entry calendar-entry--"+(row.schedule_status==="cancelled"?"cancelled":row.confidence)} title={status(row)} data-selected={selected?.id===row.id||undefined} disabled={workspaceBlocked} onClick={()=>{if(selected?.id===row.id)return;if(allowNavigation()){closeWorkspace();setDetail({groupId,row});}}}>
            <EventIcon eventType={row.event_type}/><span className="calendar-entry-copy"><strong>{eventLabel(row.event_type)}</strong>{row.phase&&<span>{translateLabel(row.phase)}{row.cycle_id?" · "+t("Linked"):""}</span>}{row.follow_rule_id&&<small>{t("Follows")} {translateLabel(row.follow_parent_label??"")}</small>}{eventDay(row,date)&&<small className="calendar-day-number">{displayEventDay(eventDay(row,date))}</small>}{stagesOn(row,date).map(stage=><small className="calendar-stage-label" key={stage.id}>{displayStageName(stage.name??"")} · {t("Est.")}</small>)}<small>{calendarTime(row,date)}</small><small>{owner(row)}</small><small className="calendar-entry-status">{status(row)}</small>{row.entry_cycle_date&&<small>{t("Cycle")} {row.entry_cycle_date} · {row.entry_session_key?displayCalendarSession(row.entry_session_key):""}</small>}{row.review&&<small>{t("Record: {publication} · {scope}",{publication:translateLabel(row.review.publication),scope:translateLabel(row.review.scope)})}</small>}</span>
          </button>)}
          {!events.length&&view!=="Month"&&<small className="calendar-empty">{t("No scheduled events")}</small>}
        </section>;
      })}</div>}
    </section>)}
    {selected&&!sharedCard&&<section className="data-panel calendar-detail" aria-label={t("Schedule details")}>
      <div className="calendar-controls"><EventIcon eventType={selected.event_type}/><h2>{svsCycle?t("State of Power (SvS)"):eventLabel(selected.event_type)}</h2><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(allowNavigation())setDetail(null);}}>{t("Close details")}</button></div>
      <p>{owner(selected)} · {status(selected)}{selected.phase?" · "+translateLabel(selected.phase):""}</p>
      <p>{formatDate(selected.starts_at)}{selected.precision==="minute"?" · "+calendarTime(selected,selected.starts_at.slice(0,10)):""}{selected.ends_at?" — until "+calendarEndLabel(selected.ends_at,selected.precision):""}</p>
      {canEdit&&selected.follow_rule_id?<FollowScheduleDetails key={selected.id} groupId={groupId} row={selected} writable={writable&&!workspaceBlocked} onStopped={()=>saved()}/>:writable&&<div className="calendar-controls"><button className="button button--quiet" disabled={workspaceBlocked} onClick={()=>{if(!allowNavigation())return;setCycleEditor(null);setEditor({groupId,row:selected});setDetail(null);}}>{t("Edit schedule")}</button></div>}
      {canEdit&&selected.cycle_id&&<CycleDetails key={selected.id} groupId={groupId} cycleId={selected.cycle_id} writable={writable&&!workspaceBlocked} onChanged={saved} onSelect={row=>{if(row.id!==selected.id&&!workspaceBlocked&&allowNavigation()){closeWorkspace();setDetail({groupId,row});}}}/>}
      {canEdit&&selected.scope==="alliance"&&["bear_trap","foundry","canyon"].includes(selected.event_type)&&<details><summary>{t("Advanced event data")}</summary><CalendarEventLink key={selected.id} groupId={groupId} row={selected} writable={writable} workspaceBlocked={workspaceBlocked} onEditingChange={setWorkspaceBlocked} onRevision={revision=>{setDetail(current=>current?.groupId===groupId&&current.row.id===selected.id?{groupId,row:{...current.row,revision}}:current);setRetry(n=>n+1);}}/></details>}
      {!canEdit&&selected.review?.event_id&&<button className="button button--secondary" onClick={()=>navigate("/events/"+encodeURIComponent(selected.review!.event_id!))}>{t("View published results")}</button>}
       <EventStageTimeline key={selected.id} row={selected}/>
      {reference&&<details><summary>{t("Game reference")}</summary><EventCatalogSummary event={reference}/></details>}
      {selected.rolling_status&&<p role="status">{t(selected.rolling_status==="active"?"Automatic renewal · 60-day forecast":selected.rolling_status==="conflict"?"Automatic renewal paused: a matching scheduled or cancelled date already exists. Review the calendar before creating a replacement series.":"Automatic renewal stopped")}</p>}
      <p>{t("Source: {source}",{source:t(selected.source==="manual"?"Manual schedule":"Recurring forecast")})}{selected.series_id?" · "+t("Recurring series"):""}</p>
    </section>}
  </div>;
}
