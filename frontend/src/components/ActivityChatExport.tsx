import {useRef,useState} from "react";
import {t} from "../lib/i18n";

export function ActivityChatExport({zero,attended}:{zero:string;attended:string}){
 return <details className="data-panel activity-review-criteria activity-chat-export">
  <summary>{t("Export attendance for chat")}</summary>
  <p>{t("Current main roster for the selected period. Players who joined during the period are excluded. Confirmed outcomes only; table filters do not affect the export.")}</p>
  <div className="activity-chat-blocks">
   <ChatBlock key={"zero:"+zero} title="No participation" text={zero}/>
   <ChatBlock key={"attended:"+attended} title="Participants, least attended first" text={attended}/>
  </div>
 </details>;
}

function ChatBlock({title,text}:{title:"No participation"|"Participants, least attended first";text:string}){
 const field=useRef<HTMLTextAreaElement>(null);
 const [status,setStatus]=useState<"copied"|"manual"|null>(null);
 async function copy(){
  try{
   await navigator.clipboard.writeText(text);
   setStatus("copied");
  }catch{
   field.current?.focus();
   field.current?.select();
   setStatus("manual");
  }
 }
 return <div className="activity-chat-block">
  <h3>{t(title)}</h3>
  {text?<><textarea ref={field} aria-label={t(title)} readOnly rows={6} value={text}/>
   <button type="button" className="button button--quiet" onClick={copy} aria-label={t(title==="No participation"?"Copy non-participants":"Copy participants")}>{t("Copy for chat")}</button>
   <span role="status">{status==="copied"?t("Attendance list copied.") :status==="manual"?t("Clipboard unavailable. Text selected; use your device's Copy command."):""}</span>
  </>:<p>{t("No players in this list.")}</p>}
 </div>;
}
