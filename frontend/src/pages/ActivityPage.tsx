import {t,translateLabel} from "../lib/i18n";
import {useEffect,useMemo,useState} from "react";
import {PageHeader,SectionHeader} from "../components/Page";
import {EmptyState,ErrorState,LoadingState} from "../components/Feedback";
import {PeriodSelect} from "../components/ActivityShared";
import {api} from "../lib/api";
import {eventName,participationKinds,participationReport,period,type AnalyticsReport,type ParticipationKind} from "../lib/analytics";
import {useAuth} from "../lib/auth";
import {useGroupContext} from "../lib/group-context";
import {PlayerAvatar} from "../components/PlayerAvatar";
import {PlayerQuickView} from "../components/PlayerQuickView";
import {reviewEvents,reviewFacts,previousPeriod,trend,matchesReview,matchesCriteria,defaultCriteria,compareActualAttendance,attendanceChatBlocks,type ReviewFilter} from "../lib/activity-review";
import {ActivityMatrix} from "../components/ActivityMatrix";
import {ActivityCalendarCoverage} from "../components/ActivityCalendarCoverage";
import {ActivityChatExport} from "../components/ActivityChatExport";

const presets=[["all","All players"],["absences","Confirmed absences"],["noShows","Registered no-shows"],["issues","Needs review"]] as const;
type Preset=typeof presets[number][0];
type Roster="current"|"former"|"all";
type Sort="name"|"attendedAsc"|"attendedDesc"|"review"|"noShows"|"streak"|"decline";
type View="summary"|"matrix";
const summarize=(n:number,key:"{count} confirmed absent"|"{count} registered no-shows"|"{count} unresolved")=>t(key,{count:n});

export function ActivityPage(){
 const {selectedGroup}=useGroupContext(),{canEdit}=useAuth();
 const [days,setDays]=useState(30),[query,setQuery]=useState(""),[sort,setSort]=useState<Sort>("name");
 const [roster,setRoster]=useState<Roster>("current"),[filter,setFilter]=useState<Preset>("all"),[view,setView]=useState<View>("summary"),[compareType,setCompareType]=useState<ParticipationKind|"">("");
 const [criteria,setCriteria]=useState(defaultCriteria);
 const [coverageOpen,setCoverageOpen]=useState(false);
 const [selection,setSelection]=useState<{key:string;fid:string}|null>(null);
 const [result,setResult]=useState<{key:string;report?:AnalyticsReport;error?:string}|null>(null);
 const [previous,setPrevious]=useState<{key:string;report?:AnalyticsReport;error?:boolean}|null>(null);
 const gid=selectedGroup?.id,currentKey=JSON.stringify([gid,days]);
 useEffect(()=>{
  let live=true;
  if(gid){
   const p=period(days);
   api.analytics(gid,"",p.start,p.end).then(report=>{if(live)setResult({key:currentKey,report:participationReport(report)})}).catch(e=>{if(live)setResult({key:currentKey,error:String(e.message)})});
  }
  return()=>{live=false};
 },[gid,days,currentKey]);

 const data=result?.key===currentKey?result.report:undefined,error=result?.key===currentKey?result.error:undefined;
 const compare=canEdit?compareType:"",needsPrevious=!!compare;
 const priorKey=data?JSON.stringify([data.group_id,data.start,data.end]):"";
 useEffect(()=>{
  if(!data||!needsPrevious)return;
  let live=true;
  const p=previousPeriod(data.start,data.end);
  api.analytics(data.group_id,"",p.start,p.end).then(report=>{if(live)setPrevious({key:priorKey,report})}).catch(()=>{if(live)setPrevious({key:priorKey,error:true})});
  return()=>{live=false};
 },[data,priorKey,needsPrevious]);

 const events=useMemo(()=>data?reviewEvents(data):[],[data]);
 const facts=useMemo(()=>new Map((data?.players??[]).map(p=>[p.fid,reviewFacts(events,p)])),[events,data]);
 const chat=useMemo(()=>canEdit&&data?.published_events?attendanceChatBlocks(data,facts):null,[canEdit,data,facts]);
 const prior=previous?.key===priorKey?previous:null;
 const priorReport=prior?.report;
 const deltas=useMemo(()=>{
  const values=new Map<string,number|null>();
  if(!compare||!data||!priorReport)return values;
  const now=events.filter(e=>e.event_type===compare),then=reviewEvents(priorReport).filter(e=>e.event_type===compare);
  const former=new Map(priorReport.players.map(p=>[p.fid,p]));
  for(const p of data.players){
   const old=former.get(p.fid);
   values.set(p.fid,trend(reviewFacts(now,p),old?reviewFacts(then,old):undefined));
  }
  return values;
 },[compare,data,events,priorReport]);

 const scope=canEdit?roster:"current",activeFilter=canEdit?filter:"all";
 const activeSort=canEdit||sort==="attendedAsc"||sort==="attendedDesc"?sort:"name";
 const selected=selection?.key===currentKey?selection.fid:null;
 const players=(data?.players??[]).filter(p=>{
  const current=p.group_status==="active"&&p.primary_alliance_id===data?.alliance_id;
  return (scope==="all"||(scope==="current"?current:!current))&&((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.trim().toLowerCase())&&(!canEdit||matchesCriteria(facts.get(p.fid)!,criteria));
 });
 const count=(preset:ReviewFilter,p:typeof players[number])=>matchesReview(preset,facts.get(p.fid)!,p,data!.start,data!.end,null);
 const visible=players.filter(p=>count(activeFilter,p)).sort((a,b)=>{
  const x=facts.get(a.fid)!,y=facts.get(b.fid)!;
  const order=activeSort==="attendedAsc"||activeSort==="attendedDesc"?compareActualAttendance(x,y,activeSort==="attendedDesc"):
   activeSort==="decline"&&compare?(deltas.get(a.fid)??Infinity)-(deltas.get(b.fid)??Infinity):
   activeSort==="streak"?y.streak-x.streak:
   activeSort==="noShows"||activeSort==="name"&&activeFilter==="noShows"?y.noShows-x.noShows:
   activeSort==="name"&&activeFilter==="issues"?y.reviewIssues-x.reviewIssues:
   activeSort==="review"||activeSort==="name"&&activeFilter==="absences"?y.absenceWithoutNoShow-x.absenceWithoutNoShow:0;
  return order||(a.nickname??a.fid).localeCompare(b.nickname??b.fid)||a.fid.localeCompare(b.fid);
 });
 const inspect=(fid:string)=>setSelection({key:currentKey,fid});
 const active=visible.find(p=>p.fid===selected),activeIndex=visible.indexOf(active!);
 const matrix=canEdit&&view==="matrix";

 return <div className="page intelligence-page activity-page">
  <PageHeader title={t("Player activity")} description={t("Player attendance and registration for published events.")}/>
  <div className="activity-toolbar activity-filter-panel activity-primary-filters" role="group" aria-label={t("Activity filters")}>
   <PeriodSelect days={days} onChange={setDays}/>
   <label>{t("Sort by")}<select value={activeSort} onChange={e=>setSort(e.target.value as Sort)}>
    <option value="name">{t("Name")}</option>
    <option value="attendedAsc">{t("Least attended")}</option><option value="attendedDesc">{t("Most attended")}</option>
    {canEdit&&<><option value="review">{t("Most confirmed absences")}</option><option value="noShows">{t("Most confirmed no-shows")}</option><option value="streak">{t("Latest missed-day streak")}</option>{compare&&<option value="decline">{t("Largest decline")}</option>}</>}
   </select></label>
   <label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or ID")}/></label>
  </div>
  {chat&&<ActivityChatExport key={currentKey} {...chat}/>}
  {canEdit&&<div className="activity-presets" role="group" aria-label={t("Review filter")}>{presets.map(([value,label])=><button type="button" className={"button "+(value===activeFilter?"button--primary":"button--quiet")} key={value} aria-pressed={value===activeFilter} onClick={()=>setFilter(value)}>{t(label)}{data&&value!=="all"&&<span className="activity-preset-total" aria-hidden="true">{players.filter(p=>count(value,p)).length}</span>}</button>)}</div>}
  {canEdit&&activeFilter!=="all"&&<p className="activity-explainer">{t(activeFilter==="absences"?"Confirmed absences, excluding non-selection and registered no-shows.":activeFilter==="noShows"?"Confirmed no-shows after registration for a legion. A player may have attended a different legion.":"Published records with missing or unclear outcomes. These are not absences.")}</p>}
  {canEdit&&<details className="data-panel activity-review-criteria">
   <summary>{t("Advanced review filters")}</summary>
   <div className="activity-criteria-grid">
    <label>{t("Roster")}<select value={roster} onChange={e=>setRoster(e.target.value as Roster)}><option value="current">{t("Current home roster")}</option><option value="former">{t("Historical participants")}</option><option value="all">{t("All player records")}</option></select></label>
    <label>{t("Compare previous period")}<select value={compareType} onChange={e=>{const value=e.target.value as ParticipationKind|"";setCompareType(value);if(!value&&sort==="decline")setSort("name")}}><option value="">{t("No comparison")}</option>{participationKinds.map(kind=><option key={kind} value={kind}>{translateLabel(eventName(kind))}</option>)}</select></label>
    <label>{t("Minimum confirmed absences (excluding non-selection)")}<input type="number" min={0} step={1} value={criteria.minAbsences} onChange={e=>setCriteria(old=>({...old,minAbsences:e.target.value}))}/></label>
    <label className="activity-compare-control"><input type="checkbox" checked={criteria.enough} onChange={e=>setCriteria(old=>({...old,enough:e.target.checked}))}/>{t("Sufficient personal evidence only")}</label>
    <button type="button" className="button button--quiet" onClick={()=>setCriteria(defaultCriteria)}>{t("Clear review criteria")}</button>
   </div>
   <div className="activity-view-controls" role="group" aria-label={t("Activity view")}>
    <button type="button" className={"button "+(!matrix?"button--primary":"button--quiet")} aria-pressed={!matrix} onClick={()=>setView("summary")}>{t("Activity summary")}</button>
    <button type="button" className={"button "+(matrix?"button--primary":"button--quiet")} aria-pressed={matrix} onClick={()=>setView("matrix")}>{t("Participation matrix")}</button>
   </div>
  </details>}
  {matrix&&<button type="button" className="button button--quiet activity-back-to-summary" onClick={()=>setView("summary")}>{t("Back to activity summary")}</button>}
  {!gid?<EmptyState title={t("No group selected")} description={t("Select a group to see activity.")}/>:error?<ErrorState message={error}/>:!data?<LoadingState label={t("Loading activity")}/>:<>
   {compare&&<p className="activity-explainer" role="status">{prior?.error?t("Previous period unavailable"):!prior?.report?t("Loading previous period"):t("Compares the same event type using known outcomes in both periods.")}</p>}
   {!data.published_events?<EmptyState title={t("No published events in this period")} description={t("Activity statistics appear when reviewed results are published.")}/>:!visible.length?<EmptyState title={t("No matching player records")} description={t("Change the filter or date period.")}/>:<section className="data-panel data-panel--page activity-report" aria-label={t("Player activity report")}>
    <SectionHeader title={t("Activity by player")} description={t("{shown} of {total} matching player records · {start} — {end} UTC",{shown:visible.length.toLocaleString(),total:players.length.toLocaleString(),start:data.start,end:data.end})}/>
    {matrix?<ActivityMatrix groupId={data.group_id} events={events} players={visible} onPlayer={inspect}/>:<div className="table-wrap activity-compact-report">
     <table role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">{t("Player")}</th><th scope="col" role="columnheader">{t("Attendance")}</th><th scope="col" role="columnheader">{t("Last actual attendance")}</th><th scope="col" role="columnheader">{t("Last registration")}</th>{compare&&<th scope="col" role="columnheader">{t("Previous period change")}</th>}</tr></thead>
      <tbody role="rowgroup">{visible.map(p=>{
       const f=facts.get(p.fid)!,change=deltas.get(p.fid)??null;
       return <tr key={p.fid} role="row">
        <th scope="row" role="rowheader"><button type="button" className="table-link roster-player" aria-haspopup="dialog" onClick={()=>inspect(p.fid)}><PlayerAvatar url={p.avatar_url}/><span>{p.nickname??p.fid}</span></button></th>
        <td role="cell"><span className="activity-compact-outcomes">
         {f.attended>0?<span className="activity-positive">{t("{count} attended events",{count:f.attended})}</span>:<span className="activity-unknown">{t("No confirmed actual attendance")}</span>}
         {f.absenceWithoutNoShow>0&&<span className="activity-negative">{summarize(f.absenceWithoutNoShow,"{count} confirmed absent")}</span>}
         {f.noShows>0&&<span className="activity-negative">{summarize(f.noShows,"{count} registered no-shows")}</span>}
         {canEdit&&f.reviewIssues>0&&<span className="activity-unknown">{summarize(f.reviewIssues,"{count} unresolved")}</span>}
        </span></td>
        <td role="cell"><span className="activity-compact-label" aria-hidden="true">{t("Last actual attendance")}: </span>{f.lastParticipation??"—"}</td>
        <td role="cell"><span className="activity-compact-label" aria-hidden="true">{t("Last registration")}: </span>{f.lastRegistration??"—"}</td>
        {compare&&<td role="cell"><span className="activity-compact-label" aria-hidden="true">{t("Previous period change")}: </span>{change===null?"—":t("{change} pp",{change:(change>0?"+":"")+change.toFixed(1)})}</td>}
       </tr>;
      })}</tbody>
     </table>
    </div>}
   </section>}
   <details className="data-panel activity-review-criteria"><summary>{t("How to read this report")}</summary><p>{t("Missing records do not imply absence.")} {t("Sorting by attendance puts players without attendance evidence last.")} {t("Registration is shown separately from attendance. Bear is counted once per cycle, including academy traps.")}</p></details>
   {canEdit&&<details className="data-panel activity-review-criteria" onToggle={e=>setCoverageOpen(e.currentTarget.open)}><summary>{t("Recording diagnostics")}</summary>{coverageOpen&&<ActivityCalendarCoverage groupId={data.group_id} start={data.start} end={data.end}/>}</details>}
  </>}
  {data&&active&&<PlayerQuickView key={data.group_id+":"+active.fid} groupId={data.group_id} activityPlayer={active} start={data.start} end={data.end} onClose={()=>setSelection(null)} onPrevious={activeIndex>0?()=>inspect(visible[activeIndex-1].fid):undefined} onNext={activeIndex>=0&&activeIndex+1<visible.length?()=>inspect(visible[activeIndex+1].fid):undefined} historyOnly/>}
 </div>;
}
