import {t,getLocale} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {gameCatalogText} from "../lib/i18n/game-catalog-text";
import {useActionDialog} from "../lib/action-dialog";
import {useRef,useState} from "react";
import {api} from "../lib/api";
import type {CalendarOccurrence} from "../lib/calendar";
import {allowNavigation,useNavigationGuard} from "../lib/navigation-guard";

export function FollowScheduleDetails({groupId,row,writable,onStopped}:{groupId:string;row:CalendarOccurrence;writable:boolean;onStopped:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const lock=useRef(false);
  const {confirmAction}=useActionDialog(groupId+":"+row.id+":"+(row.follow_rule_id??""));
  useNavigationGuard(false,busy);
  async function stop(){
    if(lock.current||!row.follow_rule_id||!allowNavigation()||!await confirmAction({title:"Stop following?",message:"Stop following the parent? Past and already-started dates remain visible.",confirmLabel:"Stop following"})||lock.current)return;
    lock.current=true;setBusy(true);setError("");
    try{await api.stopFollow(groupId,row.follow_rule_id);onStopped();}
    catch(e){setError(e instanceof Error?e.message:"Unable to stop following");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section aria-label={t("Parent schedule")}><p>{t("Follows {parent}. Change dates in the parent schedule; this event updates automatically.",{parent:gameCatalogText(row.follow_parent_label??"",getLocale())})}</p>
    {writable&&row.follow_active&&<button type="button" className="button button--quiet" disabled={busy} onClick={()=>void stop()}>{t("Stop following")}</button>}
    {error&&<p role="alert">{displayError(error)}</p>}</section>;
}
