import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useActionDialog} from "../lib/action-dialog";
import { useAuth } from "../lib/auth";
import { allowNavigation } from "../lib/navigation-guard";
import { ArrowLeft, FileCheck2 } from "lucide-react";
import { EventCalendarLinks } from "../components/CalendarEventLink";
import { EventIcon } from "../components/EventIcon";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { eventLabel, formatDate } from "../lib/format";
import { navigate, replaceCurrentLocation } from "../lib/router";
import { PublishedEventResults } from "../components/PublishedEventResults";
import { ManualEventEditor, supportsManualEditor } from "../components/ManualEventEditor";
import type { EventRecord } from "../lib/types";

export function EventDetailPage({ id }: { id: string }) {
  const {canEdit}=useAuth();
  const { selectedGroup, alliances } = useGroupContext();
  const [loaded, setLoaded] = useState<{key:string;record:EventRecord}|null>(null);
  const key=selectedGroup?.id+":"+id;
  const {confirmAction,promptDate}=useActionDialog(key);
  const record=loaded?.key===key?loaded.record:null;
  const setRecord=(record:EventRecord)=>setLoaded({key,record});
  const [failure, setFailure] = useState<{key:string;message:string}|null>(null);
  const error=failure?.key===key?failure.message:"";
  const [managementError,setManagementError]=useState("");
  const [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(false);
  const [version,setVersion]=useState(0);
  useEffect(() => { let live=true; if (selectedGroup) api.event(selectedGroup.id,id).then(r=>{if(live)setLoaded({key,record:r});}).catch(e=>{if(live)setFailure({key,message:e.message});}); return()=>{live=false}; }, [id, selectedGroup,key]);
  if (!selectedGroup) return <div className="page event-detail-page"><LoadingState label={t("Selecting group")} /></div>;
  if (error) return <div className="page event-detail-page"><ErrorState message={error} /></div>;
  if (!record) return <div className="page event-detail-page"><LoadingState label={t("Loading event record")} /></div>;
  const editable=canEdit&&alliances.some(a=>a.group_id===selectedGroup.id&&a.id===record.alliance_id&&a.alliance_type==="primary"&&a.status==="active")&&selectedGroup.status==="active";
  const manage=async(action:"delete"|"correct"|"discard_correction"|"date")=>{
    if(editing||busy||!allowNavigation())return;
    const date=action==="date"?await promptDate("Edit event date","Event date (UTC)",record.occurred_on):null;
    if(action==="date"&&(!date||date===record.occurred_on))return;
    if(action!=="correct"&&!await confirmAction({
      title:action==="discard_correction"?"Discard correction?":action==="delete"?"Delete event?":"Change event date?",
      message:action==="discard_correction"?"Discard your draft changes? The published results will stay as they are.":action==="delete"?"Permanently delete this event and all results?"+(record.status==="published"?" Published statistics will change.":""):"Change event date to "+date+"?",
      confirmLabel:action==="discard_correction"?"Discard correction":action==="delete"?"Delete event":"Change date",
      danger:action==="delete"||action==="discard_correction",
    }))return;
    setBusy(true);setManagementError("");
    try{const result=await api.manageEvent(selectedGroup.id,id,{action,confirmed:true,...(date?{occurred_on:date}:{})});if(result.event_id){const path="/events/"+encodeURIComponent(result.event_id);if(action==="discard_correction")replaceCurrentLocation(path);else navigate(path);return}if(action==="delete"){navigate("/events");return}setRecord(await api.event(selectedGroup.id,id));setVersion(v=>v+1)}catch(e){setManagementError(e instanceof Error?e.message:"Action failed")}finally{setBusy(false)}
  };
  return <div className="page event-detail-page"><button className="back-link back-link--page" onClick={() => navigate("/events")}><ArrowLeft size={18} />{t("Event history")}</button><header className="event-header"><div><span className="event-header__type"><EventIcon eventType={record.event_type} />{eventLabel(record.event_type)}</span><h1>{formatDate(record.occurred_on)}</h1><p>{record.alliance_name ?? t("Alliance")} · <span className={`status status--${record.status}`}>{record.correction_of?t("Correction draft"):translateLabel(record.status)}</span></p></div><span className="event-header__id mono">ID {record.id.slice(0, 12)}</span></header>{editable&&<><div className="data-panel event-management"><div className="manual-controls">{record.correction_of?<button className="button button--secondary" disabled={busy||editing} onClick={()=>void manage("discard_correction")}>{t("Discard correction")}</button>:record.status==="draft"?<button className="button button--secondary" disabled={busy||editing} onClick={()=>void manage("date")}>{t("Edit date")}</button>:supportsManualEditor(record.event_type)&&<button className="button button--secondary" disabled={busy||editing} onClick={()=>void manage("correct")}>{t("Correct published results")}</button>}{!record.correction_of&&<button className="button button--quiet event-delete-button" disabled={busy||editing} onClick={()=>void manage("delete")}>{t("Delete event")}</button>}</div>{managementError&&<div role="alert" className="notice notice--error">{displayError(managementError)}</div>}<p className="manual-help">{t(record.correction_of?"The published results stay visible until you publish this correction.":"For scheduled events, use the linked calendar workspace below. Historical corrections remain available here.")}</p></div>{!record.correction_of&&<EventCalendarLinks key={selectedGroup.id+":"+record.id+":"+version} groupId={selectedGroup.id} eventId={record.id}/>}</>}{editable&&supportsManualEditor(record.event_type) && <ManualEventEditor key={selectedGroup.id + ":" + record.id+":"+version} groupId={selectedGroup.id} record={record} onEditingChange={setEditing} onPublished={() => record.correction_of?replaceCurrentLocation("/events/"+encodeURIComponent(record.correction_of)):setRecord({...record,status:"published"})} />}{!editable&&supportsManualEditor(record.event_type)&&<PublishedEventResults key={selectedGroup.id+":"+record.id} groupId={selectedGroup.id} eventId={record.id}/>}{(!supportsManualEditor(record.event_type) || !!record.participants?.length) && <section className="data-panel data-panel--page"><div className="section-header"><div><h2>{t("Legacy results")}</h2><p>{t("Participation and raw event-specific values will appear here after review.")}</p></div><FileCheck2 size={20} /></div>{record.participants?.length ? <div className="table-wrap"><table><thead><tr><th>FID</th><th>{t("Player")}</th><th>{t("Presence")}</th><th>{t("Roster role")}</th><th>{t("Raw points")}</th></tr></thead><tbody>{record.participants.map((participant) => <tr key={participant.fid}><td className="mono">{participant.fid}</td><td>{participant.nickname}</td><td><span className={"event-outcome event-outcome--"+participant.presence_status}>{translateLabel(participant.presence_status.replaceAll("_", " "))}</span></td><td>{participant.roster_role?translateLabel(participant.roster_role):t("Unknown")}</td><td>{participant.raw_points ?? "—"}</td></tr>)}</tbody></table></div> : <EmptyState compact title={t("No reviewed results")} description={t("No participant result records have been added to this event.")} />}</section>}</div>;
}
