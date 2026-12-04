import {bearAttribution,bearOcrReconciliation,type BearOcrScope} from "../lib/bearCycle";
import {t,translateLabel} from "../lib/i18n";
import {displayError,displayOcrWarning} from "../lib/i18n/errors";
import {useActionDialog} from "../lib/action-dialog";
import { useNavigationGuard } from "../lib/navigation-guard";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { api, type OcrPreview } from "../lib/api";
import { parseScreenshot, normalizeName, type FoundryImportInfo, type ScoreRegion } from "../lib/ocrParser";
import {makeScoreCrop} from "../lib/ocrScoreRetry";
import { matchPlayerWithRemembered,readRememberedNames,storeRememberedNames,clearRememberedNames } from "../lib/ocrMatching";
import { previewRowKey, reviewImportState, reviewRowIssue, canyonReviewRows, type ReviewRow } from "../lib/ocrReview";
import type { Player } from "../lib/types";
import {CanyonSummaryView} from "./CanyonSummaryView";
import {FoundryReportView} from "./FoundryReportView";
import {mergeFoundryReports,foundryReportReady} from "../lib/foundryReport";
import {cachedOcrPreview} from "../lib/ocrCache";
import {diagnosticExport,downloadDiagnostics} from "../lib/ocrDiagnostics";
import {AvatarMatchHint} from "./AvatarMatchHint";
import {OcrPlayerPicker} from "./OcrPlayerPicker";
import {OcrScoreRetry} from "./OcrScoreRetry";
import {classifyOcrWarnings} from "../lib/ocrWarnings";

type Item = { id: number; file: File; status: "pending" | "running" | "done" | "error"; result?: OcrPreview; prepared?:Blob; cached?:boolean; error?: string };
const MAX_FILES = 30;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

async function prepare(file: File, limit: number): Promise<Blob> {
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Original image exceeds 20 MiB.");
  if (!["image/png", "image/jpeg"].includes(file.type)) throw new Error("Choose PNG or JPEG screenshots.");
  if (file.size <= limit) return file;
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 24_000_000) throw new Error("Image resolution is too large.");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image preparation is unavailable.");
    for (const scale of [1, .9, .8]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [.95, .85, .75]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= limit) return blob;
      }
    }
    throw new Error("Screenshot is too large. Crop it to the relevant table and retry.");
  } finally { bitmap.close(); }
}

function OriginalScreenshot({file,label=t("Original screenshot")}:{file:File;label?:string}){
  const [open,setOpen]=useState(false);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    setState("loading");
    // Decode a local raster directly into pixels. No object URL, dynamic
    // image source, HTML interpretation or additional network request.
    const draw=async()=>{
      try{
        if(file.size>MAX_SOURCE_BYTES||!["image/png","image/jpeg"].includes(file.type))throw new Error("Unsupported image");
        const bitmap=await createImageBitmap(file);
        try{
          if(!active)return;
          if(bitmap.width*bitmap.height>24_000_000)throw new Error("Image resolution is too large");
          const target=canvas.current;
          const context=target?.getContext("2d");
          if(!target||!context)throw new Error("Preview unavailable");
          target.width=bitmap.width;target.height=bitmap.height;
          context.drawImage(bitmap,0,0);
          setState("ready");
        }finally{bitmap.close()}
      }catch{if(active)setState("error")}
    };
    void draw();
    return ()=>{active=false};
  },[file,open]);
  return <details className="ocr-original" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{label}</summary>{open&&<>
    <canvas ref={canvas} role="img" aria-label={t("Original screenshot preview")} hidden={state!=="ready"}/>
    {state==="loading"&&<p role="status">{t("Decoding screenshot…")}</p>}
    {state==="error"&&<p role="alert">{t("Cannot display this screenshot. Check the original file.")}</p>}
  </>}</details>;
}

export function ScreenshotImport({groupId,eventId,sessionId,disabled,onBusy,onPendingChange,eventType,sessionKey,players,eventScope,bearScope,onImport}:{groupId:string;eventId:string;sessionId:string;disabled:boolean;onBusy:(busy:boolean)=>void;onPendingChange?:(key:string,pending:boolean)=>void;eventType:string;sessionKey:string;players:Player[];eventScope?:BearOcrScope;bearScope?:BearOcrScope;onImport:(rows:ReviewRow[],info?:FoundryImportInfo)=>Promise<void>}) {
  const [config,setConfig]=useState<{configured:boolean;max_image_bytes:number}|null>(null);
  const [error,setError]=useState("");
  const [items,setItems]=useState<Item[]>([]);
  const [running,setRunning]=useState(false);
  const [retrying,setRetrying]=useState(false);
  const nextId=useRef(0);
  const fileInput=useRef<HTMLInputElement>(null);
  const active=useRef(true);
  const {confirmAction}=useActionDialog(groupId+":"+eventId+":"+sessionId+":"+eventType);
  const stop=useRef(false);
  const operation=useRef(false);
  const baseline=useRef("[]");
  useEffect(()=>{
    active.current=true;
    api.ocrStatus().then(v=>{if(active.current)setConfig(v)}).catch(e=>{if(active.current)setError(String(e.message))});
    return ()=>{active.current=false;stop.current=true};
  },[]);
  useNavigationGuard(items.length>0,running||retrying);
  const pendingKey=JSON.stringify([groupId,eventId,sessionId,eventType]);
  const pending=items.length>0;
  useLayoutEffect(()=>{onPendingChange?.(pendingKey,pending);return ()=>onPendingChange?.(pendingKey,false)},[pendingKey,pending,onPendingChange]);
  const patch=(id:number,value:Partial<Item>)=>{if(active.current)setItems(old=>old.map(item=>item.id===id?{...item,...value}:item))};
  const recognize=async()=>{
    if(!config?.configured||running||disabled||operation.current)return;
    operation.current=true;
    if(!await allowRebuild()){operation.current=false;return}
    const batch=items.map(i=>({...i}));
    setRunning(true);onBusy(true);stop.current=false;setError("");
    try {
      for(const item of batch.filter(i=>i.status==="pending"||i.status==="error")){
        if(stop.current||!active.current)break;
        patch(item.id,{status:"running",error:undefined});
        try {
          const image=await prepare(item.file,config.max_image_bytes);
          if(stop.current||!active.current){patch(item.id,{status:"pending"});break}
          const {preview:result,cached}=await cachedOcrPreview(JSON.stringify([groupId,eventId,sessionId]),image,()=>api.ocrPreview(groupId,eventId,sessionId,image));
          item.status="done";item.result=result;item.prepared=image;item.cached=cached;item.error=undefined;
          patch(item.id,{status:"done",result,prepared:image,cached,error:undefined});
        }catch(e){item.status="error";item.error=e instanceof Error?e.message:"Recognition failed";patch(item.id,{status:"error",error:item.error})}
      }
    }finally{
      operation.current=false;
      if(active.current){
        try{if(supported)buildReview(batch)}
        catch(e){resetReview();setError(e instanceof Error?e.message:"Unable to prepare review")}
        finally{setRunning(false);onBusy(false)}
      }
    }
  };
  const [reviewRows,setReviewRows]=useState<ReviewRow[]>([]);
  const [parseWarnings,setParseWarnings]=useState<string[]>([]);
  const [emptySources,setEmptySources]=useState<string[]>([]);
  const [initialExactIds,setInitialExactIds]=useState<Set<number>>(new Set());
  const [showExact,setShowExact]=useState(false);
  const championship=eventType==="alliance_championship";
  const mobilization=eventType==="alliance_mobilization";
  const foundryReg=eventType==="foundry_registration"||eventType==="canyon_registration",foundryResults=eventType==="foundry_results"||eventType==="canyon_results";
  const [foundryInfo,setFoundryInfo]=useState<FoundryImportInfo>({});
  const [metadataIssues,setMetadataIssues]=useState<string[]>([]);
  const supported=eventType==="bear_trap"||championship||mobilization||foundryReg||foundryResults;
  const buildReview=(batch:Item[])=>{
    const parsed=batch.flatMap(i=>i.status==="done"&&i.result?[{itemId:i.id,file:i.file.name,providerWarnings:i.result.warnings,...parseScreenshot(i.result,eventType,sessionKey,i.file.name)}]:[]);
    setEmptySources(parsed.filter(p=>!p.rows.length&&!Object.values(p.foundry??{}).some(v=>v!==undefined)).map(p=>p.file));
    const unique=new Map<string,typeof reviewRows[number]>();
    const metadata:Record<string,unknown>={},conflicting=new Set<string>();
    for(const page of parsed)for(const [k,v] of Object.entries(page.foundry??{})){
      if(v===undefined||k==="foundry_report")continue;
      if(k in metadata&&JSON.stringify(metadata[k])!==JSON.stringify(v))conflicting.add(k);else metadata[k]=v;
    }
    for(const k of conflicting)delete metadata[k];
    const ends=[...new Set(parsed.flatMap(page=>page.rankingEnd===undefined?[]:[page.rankingEnd]))];
    const combined=mergeFoundryReports(parsed.flatMap(page=>page.foundry?.foundry_report?[page.foundry.foundry_report]:[]));
    if(combined.report&&ends.length===1)combined.report.ranking_size=ends[0];
    const maxObserved=Math.max(0,...parsed.flatMap(page=>page.rows.flatMap(row=>row.rank===undefined?[]:[row.rank])));
    if(ends.length===1&&maxObserved>ends[0])combined.conflicts.push("A ranking page exceeds the observed final rank; check the battle identity.");
    if(ends.length>1)combined.conflicts.push("Conflicting final ranking positions; verify screenshots belong to one battle.");
    if(combined.report)metadata.foundry_report=combined.report;
    setMetadataIssues(eventType==="foundry_results"?[...combined.conflicts,...Array.from(conflicting,k=>"Conflicting report field: "+k),...(combined.report&&!foundryReportReady(combined.report)?["Include the full Foundry battle banner to identify the tally."]:[])]:[]);
    setFoundryInfo(metadata as FoundryImportInfo);
    const knownRoles=new Map<string,Set<"main"|"substitute">>();
    for(const page of parsed)for(const r of page.rows){if(r.role){const k=normalizeName(r.nickname);const roles=knownRoles.get(k)??new Set();roles.add(r.role);knownRoles.set(k,roles)}}
    const batchRows=parsed.flatMap(page=>{
      if(!foundryReg)return page.rows;
      const overlap=new Set(page.rows.flatMap(r=>[...(knownRoles.get(normalizeName(r.nickname))??[])]));
      return page.rows.map(r=>{const direct=knownRoles.get(normalizeName(r.nickname));const role=direct?.size===1?[...direct][0]:!page.rows.some(v=>v.role)&&overlap.size===1?[...overlap][0]:undefined;return r.role||!role?r:{...r,role}});
    });
    const sourceInstance=new Map(parsed.flatMap(page=>page.rows.map(row=>[row,page.itemId] as const)));
    const remembered=readRememberedNames(groupId);
    for(const row of foundryResults?canyonReviewRows(batchRows,ends.length===1?ends[0]:undefined):batchRows){
      const match=row.unreadableName?{fid:"",match:"unknown" as const}:matchPlayerWithRemembered(row.nickname,players,remembered);
      const key=previewRowKey(row,sourceInstance.get(row));
      const existing=unique.get(key);
      if(!existing)unique.set(key,{...row,...match,include:true,...(championship?{previewItemId:sourceInstance.get(row)}:{})});
      else unique.set(key,{...existing,source:[...new Set([existing.source,row.source])].join("; ")});
    }
    const built=[...unique.values()];
    baseline.current=JSON.stringify(built);
    const initial=reviewImportState(built,eventType);
    setInitialExactIds(new Set(built.flatMap((r,i)=>r.match==="exact"&&!initial.summary.conflicts.has(r.fid)&&!reviewRowIssue(r,eventType)?[i]:[])));
    setShowExact(false);
    setReviewRows(built);
    setParseWarnings([...parsed.flatMap(p=>[...p.warnings,...p.providerWarnings].map(w=>p.file+": "+w)),...Array.from(conflicting,k=>"Conflicting screenshot metadata: "+k+"; verify and enter it manually.")]);
  };
  const resetReview=()=>{baseline.current="[]";setReviewRows([]);setParseWarnings([]);setFoundryInfo({});setMetadataIssues([]);setEmptySources([]);setInitialExactIds(new Set());setShowExact(false)};
  const allowRebuild=()=>JSON.stringify(reviewRows)===baseline.current?Promise.resolve(true):confirmAction({title:"Rebuild OCR review?",message:"Changing this screenshot batch will reset manual corrections in its preview. Saved event results are unchanged.",confirmLabel:"Rebuild review"});
  const [imported,setImported]=useState(0);
  const [rememberNotice,setRememberNotice]=useState("");
  const done=items.filter(i=>i.status==="done").length;
  const unfinished=items.length-done;
  const canyonSummary=eventType==="canyon_results"?foundryInfo.canyon_summary:undefined;
  const foundryReport=eventType==="foundry_results"?foundryInfo.foundry_report:undefined;
  const hasReport=!!canyonSummary||foundryReportReady(foundryReport);
  const {summary,issues,suggested,ready,confirmedRows}=reviewImportState(reviewRows,eventType,hasReport);
  const bearCounts=bearScope&&bearOcrReconciliation(reviewRows,bearScope);
  const conflict=summary.conflicts.size>0;
  const ordered=reviewRows.map((r,i)=>({r,i})).sort((a,b)=>{
    const priority=(r:ReviewRow)=>!r.include?5:summary.conflicts.has(r.fid)?0:reviewRowIssue(r,eventType)?1:r.match==="suggested"?2:r.match==="manual"?3:4;
    return priority(a.r)-priority(b.r)||(foundryResults?(a.r.rank??99)-(b.r.rank??99):0)||a.i-b.i;
  });
  const clean=ordered.filter(({r})=>r.include&&r.match==="exact"&&!summary.conflicts.has(r.fid)&&!reviewRowIssue(r,eventType));
  // Stable sections prevent focus from jumping while correcting a score or
  // choosing an identity. A new problem in the initially exact group opens it.
  const exactSection=ordered.filter(({i})=>initialExactIds.has(i));
  const attention=ordered.filter(({i})=>!initialExactIds.has(i));
  const exactNeedsAttention=exactSection.some(({r})=>r.include&&(!!reviewRowIssue(r,eventType)||summary.conflicts.has(r.fid)||r.match==="suggested"));
  const canImport=ready&&!unfinished&&!emptySources.length&&!metadataIssues.length&&!disabled&&!running&&!retrying;
  const selectedRankRows=reviewRows.filter(r=>r.include&&r.rank!==undefined);
  const rankCoverage=new Set(selectedRankRows.map(r=>r.rank));
  const zeroRanks=new Set(selectedRankRows.filter(r=>r.points===0).map(r=>r.rank));
  const missingRanks=foundryReport?.ranking_size?Array.from({length:foundryReport.ranking_size},(_,i)=>i+1).filter(rank=>!selectedRankRows.some(r=>r.rank===rank&&r.fid&&Number.isSafeInteger(r.points)&&(r.points??-1)>=0&&!summary.conflicts.has(r.fid))):[];
  const {information:infoWarnings,attention:attentionWarnings}=classifyOcrWarnings(parseWarnings,reviewRows,eventType,summary.conflicts,foundryReport);
  const retryScore=async(image:Blob,region:ScoreRegion)=>{
    if(!config?.configured||disabled||running||operation.current||!active.current)throw new Error("Score retry is unavailable.");
    operation.current=true;setRetrying(true);onBusy(true);
    try{
      const crop=await makeScoreCrop(image,region);
      if(!active.current||crop.size>config.max_image_bytes)throw new Error("Score crop is unavailable.");
      return (await cachedOcrPreview(JSON.stringify([groupId,eventId,sessionId,"score-crop"]),crop,()=>api.ocrPreview(groupId,eventId,sessionId,crop))).preview;
    }finally{operation.current=false;if(active.current){setRetrying(false);onBusy(false)}}
  };
  const importResults=async()=>{
    if(!canImport||operation.current)return;
    operation.current=true;setError("");setRunning(true);
    try{
      await onImport(confirmedRows,foundryReg||foundryResults?foundryInfo:undefined);
      // Only a successful explicit import can teach aliases, not preview, retry, or selection alone.
      if(active.current){if(!storeRememberedNames(groupId,reviewRows,players))setRememberNotice("Draft saved, but this browser could not remember OCR names.");setImported(confirmedRows.length||-1);resetReview();setItems([])}
    }catch(e){if(active.current)setError(e instanceof Error?e.message:"Import failed")}
    finally{operation.current=false;if(active.current)setRunning(false)}
  };
  const removeItem=async(id:number)=>{
    if(operation.current||disabled||running)return;
    operation.current=true;
    try{
      if(!await allowRebuild())return;
      const next=items.filter(i=>i.id!==id);setItems(next);setError("");
      if(supported&&next.some(i=>i.status==="done"))buildReview(next);else resetReview();
    }catch(e){resetReview();setError(e instanceof Error?e.message:"Unable to rebuild review");
    }finally{operation.current=false}
  };
  const editRow=(i:number,patch:Partial<ReviewRow>)=>setReviewRows(old=>old.map((v,j)=>i===j?{...v,...patch}:v));
  const renderRows=(rows:typeof ordered)=><div className="ocr-review-table ocr-review-cards">{rows.map(({r,i})=>{
    const issue=reviewRowIssue(r,eventType),clash=r.include&&summary.conflicts.has(r.fid);
    const needsMetrics=foundryResults&&(r.points===undefined||r.rank===undefined||!Number.isSafeInteger(r.points)||r.points<0||!Number.isInteger(r.rank)||r.rank<1||r.rank>40||clash);
    const sourceItems=items.filter(item=>r.source.split("; ").includes(item.file.name));
    const avatarItems=items.filter(item=>item.prepared&&(r.previewItemId===undefined?item.file.name===r.avatarRegion?.source:item.id===r.previewItemId));
    const scoreItems=items.filter(item=>item.file.name===r.scoreRegion?.source&&item.prepared);
    return <article key={i} className={"ocr-review-card"+(clash?" ocr-conflict-row":"")} aria-label={t("OCR row {player}",{player:r.nickname})}>
      <div className="ocr-card-heading">
        <strong>{foundryResults&&r.rank!==undefined?"#"+r.rank+" · ":""}{r.unreadableName?"Unreadable nickname":r.nickname}</strong>
        <label className="ocr-card-include"><input type="checkbox" aria-label={t("Include {player}",{player:r.nickname})} checked={r.include} onChange={e=>editRow(i,{include:e.target.checked})}/>{t("Include")}</label>
      </div>
      {foundryResults&&<div className="ocr-card-score">{r.points===undefined?t("Points missing"):r.points.toLocaleString("en-US")}<small>{t("Personal points")}</small></div>}
      {clash&&<small className="ocr-conflict-label">{t("Conflicting results — keep one or correct values")}</small>}
      {r.include&&issue&&<small className="ocr-conflict-label">{displayError(issue)}</small>}
      <OcrPlayerPicker row={r} players={players} eventScope={eventScope??bearScope} onChoose={fid=>editRow(i,{fid,match:fid?"manual":"unknown",remembered:false})}/>
      {bearScope&&r.include&&!issue&&!clash&&r.match!=="suggested"&&<small className="manual-help">{t(({
         primary:"Counts toward primary activity",
         outside:"Trap evidence only · outside primary activity",
         unresolved:"Primary membership not verified"
       } as const)[bearAttribution(r.fid,bearScope)])}</small>}
      {(foundryResults||championship)&&r.include&&(r.match==="unknown"||r.match==="suggested")&&r.avatarRegion&&avatarItems.length===1&&<AvatarMatchHint region={r.avatarRegion} image={avatarItems[0].prepared!} players={players} onChoose={fid=>editRow(i,{fid,match:"manual",remembered:false})}/>}
      {eventType==="bear_trap"&&<label className="ocr-card-field">{t("Damage")}<input aria-label={t("Damage for {player}",{player:r.nickname})} type="number" min={1} value={r.damage??""} onChange={e=>editRow(i,{damage:e.target.value?Number(e.target.value):undefined})}/></label>}
      {foundryReg&&<label className="ocr-card-field">{t("Role")}<select aria-label={t("Role for {player}",{player:r.nickname})} value={r.role??""} onChange={e=>editRow(i,{role:(e.target.value||undefined) as ReviewRow["role"]})}><option value="">{t("Confirm role")}</option><option value="main">{t("Main")}</option><option value="substitute">{t("Substitute")}</option></select></label>}
      {foundryResults&&<details className="ocr-metric-editor" open={needsMetrics||undefined}><summary>{t("Edit rank / points")}</summary><div className="ocr-card-metrics">
        <label className="ocr-card-field">{t("Rank")}<input aria-label={t("Rank for {player}",{player:r.nickname})} type="number" min={1} max={40} value={r.rank??""} onChange={e=>editRow(i,{rank:e.target.value===""?undefined:Number(e.target.value)})}/></label>
        <label className="ocr-card-field">{t("Personal points")}<input aria-label={t("Points for {player}",{player:r.nickname})} type="number" min={0} value={r.points??""} onChange={e=>editRow(i,{points:e.target.value===""?undefined:Number(e.target.value)})}/></label>
        {r.include&&r.points===undefined&&r.scoreRegion&&scoreItems.length===1&&<OcrScoreRetry key={scoreItems[0].id+":"+r.rank} image={scoreItems[0].prepared!} region={r.scoreRegion} recognize={retryScore} onChoose={points=>editRow(i,{points})}/>}
        {r.include&&r.points===undefined&&<button type="button" className="button button--quiet" onClick={()=>editRow(i,{points:0})}>{t("Set zero")}</button>}
      </div></details>}
      {mobilization&&<div className="ocr-card-metrics"><label className="ocr-card-field">{t("Missions / {total}",{total:r.total??"—"})}<input aria-label={t("Completed for {player}",{player:r.nickname})} type="number" min={0} value={r.completed??""} onChange={e=>editRow(i,{completed:e.target.value===""?undefined:Number(e.target.value)})}/></label><label className="ocr-card-field">{t("Points")}<input aria-label={t("Points for {player}",{player:r.nickname})} type="number" min={0} value={r.points??""} onChange={e=>editRow(i,{points:e.target.value===""?undefined:Number(e.target.value)})}/></label></div>}
      <small className="table-subline">{r.source}</small>
      {sourceItems.map(item=><OriginalScreenshot key={item.id} file={item.file} label={"Source: "+item.file.name}/>)}
    </article>
  })}</div>;
  return <div className="manual-import ocr-import">
    <div className="manual-import-heading"><h3>{t(foundryReg?"Import registration screenshots":foundryResults?"Import battle result screenshots":"Import screenshots (OCR preview)")}</h3><p className="manual-help">{t(foundryReg?"Upload registration mail or final in-game Combatants lists for the selected legion. Keep the legion header, counts and Participants only footer visible.":"Upload screenshots for the selected session.")}</p></div>
    {!supported&&<p className="manual-help">{t("Automatic table parsing for this event is not available yet.")}</p>}
    <p className="manual-help">{t("Select screenshots from this session. Images are sent to Google Vision one at a time. This preview does not change player results or publish the event.")}</p>
    {imported!==0&&<p role="status">{imported>0?t("Imported and saved {count} players.",{count:imported}):t(eventType==="foundry_results"?"Imported and saved Foundry battle summary.":"Imported and saved Canyon battle summary.")} {t("Event remains a draft.")}</p>}
    {error&&<p role="alert">{displayError(error)}</p>}
    <details><summary>{t("Remembered OCR names")}</summary><p className="manual-help">{t("Successful imports remember confirmed name variants in this browser for this group for up to 90 days. They are not shared across devices. Conflicting names stay unresolved.")}</p><button type="button" className="button button--quiet" disabled={running||disabled} onClick={()=>setRememberNotice(clearRememberedNames(groupId)?"Remembered names cleared for future recognition. Current review is unchanged.":"Could not clear remembered names.")}>{t("Forget remembered names")}</button>{rememberNotice&&<p role="status">{translateLabel(rememberNotice)}</p>}</details>
    {config&&!config.configured&&<p className="manual-help">{t("Google Vision is not configured on the server.")}</p>}
    {config?.configured&&<>
      <div className="ocr-upload"><input ref={fileInput} className="ocr-native-file" aria-label={t("Choose screenshots")} type="file" accept="image/png,image/jpeg" multiple disabled={disabled||running} onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";
        if(items.length+files.length>MAX_FILES){setError("Choose at most 30 screenshots per batch.");return}
        if(!files.length)return;
        // Keep the existing preview and corrections until the officer explicitly recognizes the new batch.
        setError("");setImported(0);setItems(old=>[...old,...files.map(file=>({id:++nextId.current,file,status:"pending" as const}))]);
      }}/><button type="button" className="button button--secondary ocr-upload-button" disabled={disabled||running} onClick={()=>fileInput.current?.click()}><ImagePlus size={20}/>{t(foundryReg?"Upload registration screenshots":foundryResults?"Upload battle result screenshots":"Upload screenshots")}</button><div className="ocr-upload-caption"><strong role="status">{items.length?t("{count} screenshots selected",{count:items.length}):t("No screenshots selected")}</strong><small>{t("PNG or JPEG · up to 30 images per batch")}</small></div></div>
      {items.length>0&&<>
        <p className="manual-help" role="status">{t("{done} of {total} screenshots recognized",{done,total:items.length})}</p>
        <div className="manual-controls ocr-actions">
          <button type="button" className="button button--primary" disabled={disabled||running||items.every(i=>i.status==="done")} onClick={()=>void recognize()}>{t("Recognize screenshots")}</button>
          {running&&<button type="button" className="button button--secondary" onClick={()=>{stop.current=true}}>{t("Stop after current image")}</button>}
          <button type="button" className="button button--quiet" disabled={running||disabled||retrying} onClick={()=>{setItems([]);resetReview();setError("")}}>{t("Clear screenshots")}</button>
        </div>
        {!running&&unfinished>0&&done>0&&<p role="status">{t("Recognize or remove the {count} unfinished screenshots before importing.",{count:unfinished})}</p>}
        {!running&&emptySources.length>0&&<p role="alert">{t("No usable rows or report in: {files}. Remove or replace these screenshots before importing.",{files:emptySources.join(", ")})}</p>}
        {!running&&attentionWarnings.length>0&&<details><summary>{t("Recognition warnings ({count})",{count:attentionWarnings.length})}</summary>{attentionWarnings.map((w,i)=><p key={i}>{displayOcrWarning(w,items.map(item=>item.file.name))}</p>)}</details>}
        {!running&&infoWarnings.length>0&&<details><summary>{t("Recognition details ({count})",{count:infoWarnings.length})}</summary>{infoWarnings.map((w,i)=><p key={i}>{displayOcrWarning(w,items.map(item=>item.file.name))}</p>)}</details>}
        {!running&&supported&&done>0&&!reviewRows.length&&!canyonSummary&&!foundryReport&&<p role="status">{t("No importable rows recognized. Check the original screenshots and warnings.")}</p>}
        {!running&&(reviewRows.length>0||!!canyonSummary||!!foundryReport)&&<fieldset disabled={disabled||running||retrying} className="ocr-review-panel">
          <legend>{t("Review recognition")}</legend>
          <div className="ocr-review-counts" role="status">
            <span>{t("{count} exact matches ready",{count:clean.filter(({r})=>!r.remembered).length})}</span>{clean.some(({r})=>r.remembered)&&<span>{t("{count} remembered matches ready",{count:clean.filter(({r})=>r.remembered).length})}</span>}<span>{t("{count} suggested",{count:suggested.length})}</span><span>{t("{count} need correction",{count:issues.length})}</span><span>{t("{count} excluded",{count:reviewRows.filter(r=>!r.include).length})}</span>
          </div>
          {bearCounts?<div className="ocr-review-counts" role="status" aria-label={t("Bear screenshot reconciliation")}>
            <span>{t("On screenshots: {count} recognized rows",{count:bearCounts.recognized})}</span>
            <span>{t("Primary activity: {count} players",{count:bearCounts.primary})}</span>
            <span>{t("Outside primary activity: {count} players",{count:bearCounts.outside})}</span>
            {!!bearCounts.unresolved&&<span>{t("Membership uncertain: {count} matched players",{count:bearCounts.unresolved})}</span>}
            {!!bearCounts.needsReview&&<span>{t("To review: {count} rows",{count:bearCounts.needsReview})}</span>}
            {!!bearCounts.omitted&&<span>{t("Skipped: {count} rows",{count:bearCounts.omitted})}</span>}
            {!!bearCounts.duplicates&&<span>{t("Overlaps: {count} duplicate rows",{count:bearCounts.duplicates})}</span>}
          </div>:<p className="manual-help">{t("{rows} distinct recognized rows · {players} matched unique players.",{rows:reviewRows.length,players:summary.rows.length})}</p>}
          {canyonSummary&&<CanyonSummaryView summary={canyonSummary}/>}
          {foundryReport&&<FoundryReportView report={foundryReport}/>}
          {metadataIssues.length>0&&<div role="alert" className="notice notice--error">{metadataIssues.map(issue=><p key={issue}>{displayError(issue)}</p>)}</div>}
          {foundryResults&&reviewRows.length>0&&<p className="manual-help">{t("{ranks} distinct selected ranks · {zero} ranked zero scores. Check ranking coverage against the original mail.",{ranks:rankCoverage.size+(foundryReport?.ranking_size?" / "+foundryReport.ranking_size:""),zero:zeroRanks.size})}</p>}
          {missingRanks.length>0&&<p className="manual-help" role="status">{t("Ranks still requiring complete evidence: {ranks}.",{ranks:missingRanks.join(", ")})}</p>}
          {eventType==="foundry_results"&&foundryInfo.outcome&&<section className="ocr-battle-preview" aria-label={t("Recognized battle result")}><strong>{t("Recognized battle result · not saved yet")}</strong><dl><div><dt>{t("Outcome")}</dt><dd>{translateLabel(foundryInfo.outcome)}</dd></div><div><dt>{t("Own score")}</dt><dd>{foundryInfo.own_score?.toLocaleString("en-US")??t("Unknown")}</dd></div><div><dt>{t("Opponent score")}</dt><dd>{foundryInfo.opponent_score?.toLocaleString("en-US")??t("Unknown")}</dd></div><div><dt>{t("Opponent")}</dt><dd>{[foundryInfo.opponent_tag,foundryInfo.opponent_name,foundryInfo.opponent_state?"#"+foundryInfo.opponent_state:undefined].filter(Boolean).join(" · ")||t("Unknown")}</dd></div></dl><small>{t("These values appear in the saved editor after Review & import.")}</small></section>}
          {(foundryReg||foundryResults)&&!(eventType==="foundry_results"&&foundryInfo.outcome)&&<p className="manual-help">{Object.entries(foundryInfo).filter(([k,v])=>v!==undefined&&k!=="canyon_summary"&&k!=="foundry_report").map(([k,v])=>translateLabel(k.replaceAll("_"," "))+": "+v).join(" · ")||t(canyonSummary?"Canyon report recognized.":"No complete screenshot header detected; verify metadata manually.")}</p>}
          {foundryReg&&reviewRows.some(r=>r.include&&!r.role)&&<div className="manual-controls"><button type="button" className="button button--quiet" onClick={()=>setReviewRows(old=>old.map(r=>r.role||!r.include?r:{...r,role:"main"}))}>{t("Assign unresolved as main")}</button><button type="button" className="button button--quiet" onClick={()=>setReviewRows(old=>old.map(r=>r.role||!r.include?r:{...r,role:"substitute"}))}>{t("Assign unresolved as substitute")}</button></div>}
          {attention.length>0&&<><h4>{t("Needs attention / reviewed rows ({count})",{count:attention.length})}</h4><p className="manual-help">{t("Check suggested identities against the original screenshot. Resolve missing values and conflicting results; explicitly exclude a row only if it should not be imported.")}</p>{renderRows(attention)}</>}
          {exactSection.length>0&&<details open={showExact||exactNeedsAttention} onToggle={e=>setShowExact(e.currentTarget.open)}>
            <summary>{t(exactSection.some(({r})=>r.remembered)?"Show {count} exact / remembered matches":"Show {count} exact matches",{count:exactSection.length})}{exactNeedsAttention?" · "+t("needs attention"):""}</summary>
            {(showExact||exactNeedsAttention)&&renderRows(exactSection)}
          </details>}
          {summary.duplicates>0&&<p role="status">{t("{count} duplicate records will be merged automatically.",{count:summary.duplicates})}</p>}
          {conflict&&<div role="alert" className="notice notice--error">{t("Conflicting results: {players}. Correct or exclude the conflicting rows.",{players:[...summary.conflicts].map(fid=>players.find(p=>p.fid===fid)?.nickname??fid).join(", ")})}</div>}
          {foundryResults&&issues.length>0&&<p role="alert">{t("Some ranking rows could not be fully read. Resolve them against the original before treating the ranking as complete.")}</p>}
          <p className="manual-help">{t("By selecting Review & import, you confirm the displayed results")}{suggested.length?t(" and {count} suggested player matches",{count:suggested.length}):""}{canyonSummary?t(", including the Canyon team placement, scores and statistics"):foundryReport?t(", including the Foundry report and tally statistics"):""}{attentionWarnings.length?t(", after checking the recognition warnings"):""}{reviewRows.some(r=>!r.include)?t(" and the explicit exclusions"):""}{t(". This saves a draft only; it does not confirm full coverage or publish the event.")}</p>
          <button type="button" className="button button--primary" disabled={!canImport} onClick={()=>void importResults()}>{t("Review & import")}</button>
        </fieldset>}
        {!running&&done>0&&<details><summary>{t("OCR diagnostics")}</summary><p className="manual-help">{t("Export the recognized text, word coordinates, parsed rows and current corrections. Contains game names, player IDs and scores; no images or credentials. Share privately for debugging.")}</p><button type="button" className="button button--secondary" onClick={()=>{try{downloadDiagnostics(diagnosticExport(eventType,sessionKey,items.flatMap(item=>item.result?[{name:item.file.name,result:item.result}]:[]),reviewRows,foundryInfo))}catch{setError("Could not export OCR diagnostics.")}}}>{t("Export OCR diagnostics")}</button></details>}
        {items.map(item=><div className="ocr-preview-item" key={item.id}>
          <div className="ocr-preview-heading"><strong>{item.file.name}</strong><span className={"ocr-preview-status ocr-preview-status--"+item.status}>{translateLabel(item.status)}{item.cached?" · "+t("cached"):""}</span><button type="button" className="button button--quiet" disabled={running||disabled} onClick={()=>void removeItem(item.id)}>{t("Remove")}</button></div>
          <OriginalScreenshot file={item.file}/>
          {item.error&&<p className="notice notice--error">{displayError(item.error)}</p>}
          {item.result&&<details><summary>{t("Recognized text ({count} words)",{count:item.result.tokens.length})}</summary><textarea aria-label={t("OCR text {file}",{file:item.file.name})} readOnly rows={5} value={item.result.text}/><details><summary>{t("Debug word coordinates")}</summary><textarea aria-label={t("OCR coordinates {file}",{file:item.file.name})} readOnly rows={5} value={JSON.stringify(item.result.tokens)}/></details>{item.result.warnings.length>0&&<p>{item.result.warnings.join(", ")}</p>}</details>}
        </div>)}
      </>}
    </>}
  </div>;
}
