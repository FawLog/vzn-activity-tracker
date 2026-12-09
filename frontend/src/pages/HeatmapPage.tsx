import {useEffect,useMemo,useState} from "react";
import {ActivityMatrix} from "../components/ActivityMatrix";
import {PeriodSelect} from "../components/ActivityShared";
import {EmptyState,ErrorState,LoadingState} from "../components/Feedback";
import {PageHeader,SectionHeader} from "../components/Page";
import {PlayerQuickView} from "../components/PlayerQuickView";
import {period,type AnalyticsReport} from "../lib/analytics";
import {reviewEvents} from "../lib/activity-review";
import {api} from "../lib/api";
import {useAuth} from "../lib/auth";
import {useGroupContext} from "../lib/group-context";
import {t} from "../lib/i18n";

type Roster="current"|"former"|"all";

export function HeatmapPage(){
 const {selectedGroup}=useGroupContext();
 const {canEdit}=useAuth();
 const [days,setDays]=useState(30),[query,setQuery]=useState(""),[roster,setRoster]=useState<Roster>("current");
 const [selection,setSelection]=useState<{key:string;fid:string}|null>(null);
 const [result,setResult]=useState<{key:string;report?:AnalyticsReport;error?:string}|null>(null);
 const groupId=selectedGroup?.id,key=JSON.stringify([groupId,days,canEdit]);
 useEffect(()=>{
  if(!groupId)return;
  let live=true;
  const {start,end}=period(days);
  api.analytics(groupId,"",start,end)
   .then(report=>{if(live)setResult({key,report})})
   .catch(error=>{if(live)setResult({key,error:String(error.message)})});
  return()=>{live=false};
 },[groupId,days,key]);

 const report=result?.key===key?result.report:undefined,error=result?.key===key?result.error:undefined;
 const events=useMemo(()=>report?reviewEvents(report):[],[report]);
 const scope=canEdit?roster:"current";
 const players=useMemo(()=>{
  const search=query.trim().toLowerCase();
  return (report?.players??[]).filter(player=>{
   const current=player.group_status==="active"&&player.primary_alliance_id===report?.alliance_id;
   return (scope==="all"||(scope==="current"?current:!current))&&
    ((player.nickname??"")+" "+player.fid).toLowerCase().includes(search);
  }).sort((a,b)=>(a.nickname??a.fid).localeCompare(b.nickname??b.fid)||a.fid.localeCompare(b.fid));
 },[report,scope,query]);
 const inspect=(fid:string)=>setSelection({key,fid}),activeIndex=players.findIndex(player=>selection?.key===key&&player.fid===selection.fid);
 const active=players[activeIndex];

 return <div className="page intelligence-page activity-page heatmap-page">
  <PageHeader title={t("Activity heatmap")} description={t("Players by row, published events by column. Select a cell to see the recorded outcome.")}/>
  <div className="activity-toolbar activity-filter-panel heatmap-filter-panel" role="group" aria-label={t("Activity filters")}>
   <PeriodSelect days={days} onChange={setDays}/>
   <label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or ID")}/></label>
   {canEdit&&<label>{t("Roster")}<select value={roster} onChange={e=>setRoster(e.target.value as Roster)}><option value="current">{t("Current home roster")}</option><option value="former">{t("Historical participants")}</option><option value="all">{t("All player records")}</option></select></label>}
  </div>
  {!groupId?<EmptyState title={t("No group selected")} description={t("Select a group to see activity.")}/>:error?<ErrorState message={error}/>:!report?<LoadingState label={t("Loading activity")}/>:!events.length?<EmptyState title={t("No published events in this period")} description={t("Activity statistics appear when reviewed results are published.")}/>:!players.length?<EmptyState title={t("No matching player records")} description={t("Change the filter or date period.")}/>:<section className="data-panel data-panel--page activity-report heatmap-report" aria-label={t("Activity heatmap")}>
   <SectionHeader title={t("Participation matrix")} description={t("Scroll sideways to compare events. Player names stay visible.")}/>
   <ActivityMatrix key={key} groupId={report.group_id} events={events} players={players} onPlayer={inspect} initialWeek={days<=30?"all":"latest"}/>
  </section>}
  {report&&active&&<PlayerQuickView key={report.group_id+":"+active.fid} groupId={report.group_id} activityPlayer={active} start={report.start} end={report.end} onClose={()=>setSelection(null)} onPrevious={activeIndex>0?()=>inspect(players[activeIndex-1].fid):undefined} onNext={activeIndex+1<players.length?()=>inspect(players[activeIndex+1].fid):undefined} historyOnly/>}
 </div>;
}
