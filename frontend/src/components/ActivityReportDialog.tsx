import {t,plural,translateLabel} from "../lib/i18n";
import {useEffect,useMemo,useRef,useState} from "react";
import {Copy,X} from "lucide-react";
import {api} from "../lib/api";
import {period,type AnalyticsReport} from "../lib/analytics";
import {buildChatReport,chatLength,splitChatReport,validReportRange,CHAT_LIMIT,type ReportFormat} from "../lib/chatReport";

export function ActivityReportDialog({groupId,onClose}:{groupId:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null);
 const [range,setRange]=useState(()=>period(7)),[format,setFormat]=useState<ReportFormat>("compact");
 const [loaded,setLoaded]=useState<{key:string;data:AnalyticsReport}|null>(null),[error,setError]=useState<{key:string;message:string}|null>(null);
 const [edited,setEdited]=useState<string|null>(null),[status,setStatus]=useState(""),[retry,setRetry]=useState(0);
 const copies=useRef<Array<HTMLTextAreaElement|null>>([]);
 const today=period(1).end,key=groupId+":"+range.start+":"+range.end+":"+retry;
 const valid=validReportRange(range.start,range.end,today);
 const report=loaded?.key===key?loaded.data:null;
 const text=useMemo(()=>edited??(report?buildChatReport(report,format):""),[edited,report,format]);
 const parts=useMemo(()=>splitChatReport(text),[text]);
 useEffect(()=>{
  const el=dialog.current!,previous=document.activeElement,overflow=document.body.style.overflow;
  el.showModal();document.body.style.overflow="hidden";close.current?.focus();
  return()=>{if(el.open)el.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})};
 },[]);
 useEffect(()=>{
  if(!valid)return;
  let live=true;
  api.analytics(groupId,"",range.start,range.end).then(data=>{
   if(!live)return;
   if(data.group_id!==groupId||data.start!==range.start||data.end!==range.end){setError({key,message:t("Report range did not match the request.")});return}
   setError(null);setLoaded({key,data});
  }).catch(e=>{if(live)setError({key,message:String(e.message??e)})});
  return()=>{live=false};
 },[key,valid,groupId,range.start,range.end]);
 function changeRange(next:typeof range){setEdited(null);setStatus("");setRange(next)}
 function changeFormat(next:ReportFormat){if(next!==format){setEdited(null);setStatus("");setFormat(next)}}
 async function copy(part:string,index:number){
  setStatus("");
  try{await navigator.clipboard.writeText(part);setStatus(t("Copied message {n}.",{n:index+1}))}
  catch{copies.current[index]?.focus();copies.current[index]?.select();setStatus(t("Clipboard unavailable. Text selected; use your device's Copy command."))}
 }
 return <dialog ref={dialog} className="action-dialog activity-report-dialog" aria-labelledby="activity-report-title" onCancel={e=>{e.preventDefault();onClose()}}>
  <div className="action-dialog-content">
   <header className="activity-report-header"><h2 id="activity-report-title">{t("Activity report")}</h2><button ref={close} className="icon-button" type="button" aria-label={t("Close activity report")} onClick={onClose}><X size={20}/></button></header>
   <div className="activity-report-dates">{(["start","end"] as const).map(field=><label key={field}>{field==="start"?t("From (UTC)"):t("To (UTC)")}<span className="activity-report-date-field"><span aria-hidden="true">{range[field]?range[field].split("-").reverse().join("."):"dd.mm.yyyy"}</span><input aria-label={field==="start"?t("From (UTC)"):t("To (UTC)")} type="date" value={range[field]} max={today} onChange={e=>changeRange({...range,[field]:e.target.value})}/></span></label>)}</div>
   <div className="activity-report-presets">{[7,30].map(days=><button type="button" className="button button--quiet" key={days} onClick={()=>changeRange(period(days))}>{t("Last {n} days",{n:days})}</button>)}</div>
   <div className="activity-report-formats" role="group" aria-label={t("Report format")}>{(["compact","detailed"] as const).map(f=><button type="button" className="button button--quiet" key={f} aria-pressed={format===f} onClick={()=>changeFormat(f)}>{f==="compact"?t("Compact"):t("Detailed")}</button>)}</div>
   {!valid?<p role="alert">{t("Choose a valid inclusive period of 1 to 366 days, ending no later than today (UTC).")}</p>:error?.key===key?<div role="alert"><p>{translateLabel(error.message)}</p><button className="button button--quiet" onClick={()=>{setEdited(null);setRetry(n=>n+1)}}>{t("Retry")}</button></div>:!report?<p role="status">{t("Loading report...")}</p>:<>
    <p>{t("English plain text. Changing dates or format regenerates the text.")}</p>
    <label>{t("Edit report")}<textarea className="activity-report-editor" value={text} onChange={e=>{setEdited(e.target.value);setStatus("")}} rows={8}/></label>
    {edited!==null&&<button type="button" className="button button--quiet" onClick={()=>{setEdited(null);setStatus("")}}>{t("Reset text")}</button>}
    <p>{t(plural(parts.length,{one:"{n} message",few:"{n} messages (few)",many:"{n} messages",other:"{n} messages"}) as "{n} message"|"{n} messages (few)"|"{n} messages",{n:parts.length})} · {t("512 chat units maximum per message. Non-ASCII edits count UTF-8 bytes conservatively.")}</p>
    {parts.map((part,index)=><section className="activity-report-part" key={index} aria-label={t("Message {n}",{n:index+1})}>
     <div className="activity-report-part-heading"><strong>{t("Message {n} of {total}",{n:index+1,total:parts.length})}</strong><span>{chatLength(part)} / {CHAT_LIMIT}</span></div>
     <textarea ref={el=>{copies.current[index]=el}} aria-label={t("Message {n} text",{n:index+1})} readOnly value={part} rows={Math.min(8,Math.max(3,part.split("\n").length))}/>
     <button type="button" className="button button--primary" onClick={()=>void copy(part,index)}><Copy size={16}/> {parts.length===1?t("Copy report"):t("Copy message {n}",{n:index+1})}</button>
    </section>)}
    <p role="status" aria-live="polite">{status}</p>
   </>}
  </div>
 </dialog>;
}
