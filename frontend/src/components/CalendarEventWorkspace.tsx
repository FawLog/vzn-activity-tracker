import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {navigate} from "../lib/router";
import {useEffect,useState} from "react";
import {api} from "../lib/api";
import type {EventRecord} from "../lib/types";
import {ManualEventEditor,supportsManualEditor} from "./ManualEventEditor";

export function CalendarEventWorkspace({groupId,eventId,sessionId,onRefresh,onEditingChange,refreshVersion=0,externalBusy=false}:{groupId:string;eventId:string;sessionId?:string|null;onRefresh:()=>void;onEditingChange:(blocked:boolean)=>void;refreshVersion?:number;externalBusy?:boolean}){
  const [record,setRecord]=useState<EventRecord|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    api.event(groupId,eventId).then(r=>{if(live)setRecord(r)}).catch(e=>{if(live)setError(e.message)});
    return()=>{live=false};
  },[groupId,eventId]);
  async function correct(){
    if(busy||externalBusy)return;
    setBusy(true);setError("");
    try{
      const result=await api.manageEvent(groupId,eventId,{action:"correct",confirmed:true});
      if(result.event_id)navigate("/events/"+encodeURIComponent(result.event_id));
    }catch(e){setError(e instanceof Error?e.message:"Unable to open the correction draft");}
    finally{setBusy(false);}
  }
  return <section className="calendar-workspace" aria-label={t("Calendar event workspace")}>
    {error&&<p role="alert">{displayError(error)}</p>}
    {!record&&!error&&<p>{t("Loading event workspace…")}</p>}
    {record&&supportsManualEditor(record.event_type)&&<>
      {record.status==="published"&&<button className="button button--secondary" disabled={busy} onClick={()=>void correct()}>{t("Correct published results")}</button>}
      <ManualEventEditor key={groupId+":"+eventId} groupId={groupId} record={record} initialSessionId={sessionId??undefined} refreshVersion={refreshVersion} externalBusy={externalBusy||busy} calendarMode onEditingChange={onEditingChange} onSaved={onRefresh} onPublished={()=>{setRecord(r=>r?{...r,status:"published"}:r);onRefresh();}}/>
    </>}
  </section>;
}
