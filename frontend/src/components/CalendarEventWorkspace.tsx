import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useActionDialog} from "../lib/action-dialog";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import type {EventRecord} from "../lib/types";
import {ManualEventEditor,supportsManualEditor} from "./ManualEventEditor";

export function CalendarEventWorkspace({groupId,eventId,sessionId,onRefresh,onEditingChange,refreshVersion=0,externalBusy=false}:{groupId:string;eventId:string;sessionId?:string|null;onRefresh:()=>void;onEditingChange:(blocked:boolean)=>void;refreshVersion?:number;externalBusy?:boolean}){
  const [record,setRecord]=useState<EventRecord|null>(null);
  const [error,setError]=useState("");
  const [version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false);
  const {confirmAction}=useActionDialog(groupId+":"+eventId+":"+(sessionId??""));
  useEffect(()=>{
    let live=true;
    api.event(groupId,eventId).then(r=>{if(live)setRecord(r)}).catch(e=>{if(live)setError(e.message)});
    return()=>{live=false};
  },[groupId,eventId,version]);
  async function reopen(){
    if(busy||!await confirmAction({title:"Reopen event?",message:"Reopen published event for corrections?",confirmLabel:"Reopen event"}))return;
    setBusy(true);onEditingChange(true);setError("");
    try{await api.manageEvent(groupId,eventId,{action:"reopen",confirmed:true});setRecord(null);setVersion(v=>v+1);onRefresh();}
    catch(e){setError(e instanceof Error?e.message:"Unable to reopen event");}
    finally{setBusy(false);onEditingChange(false);}
  }
  return <section className="calendar-workspace" aria-label={t("Calendar event workspace")}>
    {error&&<p role="alert">{displayError(error)}</p>}
    {!record&&!error&&<p>{t("Loading event workspace…")}</p>}
    {record&&supportsManualEditor(record.event_type)&&<>
      {record.status==="published"&&<button className="button button--secondary" disabled={busy} onClick={()=>void reopen()}>{t("Reopen for corrections")}</button>}
      <ManualEventEditor key={groupId+":"+eventId+":"+version} groupId={groupId} record={record} initialSessionId={sessionId??undefined} refreshVersion={refreshVersion} externalBusy={externalBusy||busy} calendarMode onEditingChange={onEditingChange} onSaved={onRefresh} onPublished={()=>{setRecord(r=>r?{...r,status:"published"}:r);onRefresh();}}/>
    </>}
  </section>;
}
