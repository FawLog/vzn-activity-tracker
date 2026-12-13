import {PublicationReadiness, focusPublicationTarget, type PublicationBlocker} from "./publication-readiness";
import {displayError,displayFeedback,displayReview} from "../lib/i18n/errors";
import {translateLabel} from "../lib/i18n";
import {t} from "../lib/i18n";
import {useActionDialog} from "../lib/action-dialog";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {readRecovery,writeRecovery,removeRecovery,recoveryMatches,downloadRecovery,type DraftRecovery,type RecoveryScope} from "../lib/draftRecovery";
import {useReviewCheckpoint,reviewStorageScope,clearReviewCheckpoint,type SingleReviewDraft} from "../lib/reviewCheckpoint";
import {ReviewRecoveryNotice} from "./ReviewRecoveryNotice";
import { allowNavigation, useNavigationGuard } from "../lib/navigation-guard";
import { Plus, Trash2, X } from "lucide-react";
import { api, ApiRequestError } from "../lib/api";
import { draftSavePayload, draftValidation, saveFailureKind, normalizeFoundryAttendance, canMarkFoundryAbsent, setFoundryPoints, AUTOSAVE_DELAY } from "../lib/eventAutosave";
import type { ReviewRow } from "../lib/ocrReview";
import type { FoundryImportInfo } from "../lib/ocrParser";
import {CanyonSummaryView} from "./CanyonSummaryView";
import {FoundryReportView} from "./FoundryReportView";
import {foundryReportReady,mergeFoundryReports} from "../lib/foundryReport";
import { registrationCountsMatch, legionReview, legionRegistrationConflicts } from "../lib/foundryRegistration";
import { AttendanceFinalReview } from "./AttendanceFinalReview";
import { BearCycleReview } from "./BearCycleReview";
import { bearPresent } from "../lib/bearCycle";
import { ScreenshotImport } from "./ScreenshotImport";
import { championshipSummary, championshipRows, invalidateChampionship } from "../lib/championship";
import type { Alliance, EventRecord, ManualEvent, ManualRow, ManualSession, Player } from "../lib/types";

const definitions: Record<string, { keys: string[]; metrics: [string,string][]; registration?: boolean; battle?: boolean; attendance?: boolean }> = {
  alliance_mobilization: {keys:["main"],metrics:[["missions_completed","Completed"],["points","Points"]]},
  alliance_championship: {keys:["main"],registration:true,metrics:[]},
  foundry: {keys:["legion_1","legion_2"],registration:true,battle:true,attendance:true,metrics:[["personal_points","Personal points"]]},
  canyon: {keys:["legion_1","legion_2"],registration:true,battle:true,attendance:true,metrics:[["personal_points","Personal points"]]},
  bear_trap: {keys:["trap_1","trap_2"],attendance:true,metrics:[["damage","Damage"]]},
};
export const supportsManualEditor = (type: string) => type in definitions;
const title = (key:string) => translateLabel(key.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase()));

const choices = {
  eligibility: ["unknown","confirmed","no_duty"],
  registration: ["unknown","registered","not_registered","excused"],
  role: ["","main","substitute"],
  registered_by: ["","unknown","player","officer"],
  attendance: ["unknown","confirmed_present","confirmed_absent","excused","no_duty"],
} as const;

export function ManualEventEditor({groupId,record,onPublished,initialSessionId,onSaved,onEditingChange,calendarMode=false,refreshVersion=0,externalBusy=false}:{groupId:string;record:EventRecord;onPublished:()=>void;initialSessionId?:string;onSaved?:()=>void;onEditingChange?:(blocked:boolean)=>void;calendarMode?:boolean;refreshVersion?:number;externalBusy?:boolean}) {
  const definition=definitions[record.event_type];
  const single=definition.keys.length===1;
  const bear=record.event_type==="bear_trap";
  const sessionNoun=bear?"trap":"legion";
  const championship=record.event_type==="alliance_championship";
  const foundry=record.event_type==="foundry";
  const canyon=record.event_type==="canyon";
  const legionBattle=foundry||canyon;
  const [foundryStage,setFoundryStage]=useState<"registration"|"results">("registration");
  const [editor,setEditor]=useState<ManualEvent|null>(null);
  const [selected,setSelected]=useState("");
  const [draft,setDraft]=useState<ManualSession|null>(null);
  const {confirmAction}=useActionDialog(groupId+":"+record.id+":"+(draft?.id??""));
  const [dirty,setDirty]=useState(false);
  const [operationBusy,setBusy]=useState(false);
  const [recovery,setRecovery]=useState<DraftRecovery|null>(null);
  const [recoveryWarning,setRecoveryWarning]=useState(false);
  const scope:RecoveryScope={groupId,eventId:record.id,eventType:record.event_type,allianceId:record.alliance_id,occurredOn:record.occurred_on};
  const [loadAttempt,setLoadAttempt]=useState(0);
  const requestKey=JSON.stringify([groupId,record.id,initialSessionId??"",refreshVersion,loadAttempt]);
  const [appliedRequest,setAppliedRequest]=useState("");
  const [refreshError,setRefreshError]=useState("");
  const busy=operationBusy||externalBusy||!!recovery||!!editor&&appliedRequest!==requestKey;
  const [ocrPending,setOcrPending]=useState<Record<string,boolean>>({});
  const [reviewDirty,setReviewDirty]=useState(false);
  const reviewScope=JSON.stringify([groupId,record.id,"publication-review"]);
  const [reviewEpoch,setReviewEpoch]=useState(0);
  const onOcrPending=useCallback((key:string,pending:boolean)=>setOcrPending(old=>{if(!!old[key]===pending)return old;const next={...old};if(pending)next[key]=true;else delete next[key];return next}),[]);
  const pendingOcr=Object.keys(ocrPending).length>0;
  const operation=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const explicitRows=useRef(new Set<string>());
  const [saveState,setSaveState]=useState<"idle"|"pending"|"saving"|"saved"|"error"|"conflict">("idle");
  const [saveError,setSaveError]=useState("");
  const cancelTimer=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null}};
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [time,setTime]=useState(record.occurred_on+"T00:00");
  const [sessionKey,setSessionKey]=useState(definition.keys[0]);
  const [addingSession,setAddingSession]=useState(false);
  const [hosts,setHosts]=useState<Alliance[]>([]);
  const [host,setHost]=useState(record.alliance_id);
  useEffect(()=>{if(record.event_type==="bear_trap")api.alliances(groupId).then(v=>setHosts(v.items)).catch(e=>setError(String(e.message)))},[groupId,record.event_type]);
  const [candidates,setCandidates]=useState<Player[]>([]);
  const [trackedIds,setTrackedIds]=useState<Set<string>>(new Set());
  const [query,setQuery]=useState("");
  const [loaded,setLoaded]=useState(false);
  const [paste,setPaste]=useState("");
  const [pasteKind,setPasteKind]=useState("registration");
  const [expectedRegistered,setExpectedRegistered]=useState("");
  const [publicationChoice,setPublicationMode]=useState<SingleReviewDraft["mode"]>("auto");
  const [showRosterColumn,setShowRosterColumn]=useState(false);
  const [rosterOverrides,setRosterOverrides]=useState<Record<string,boolean>>({});
  const [sort,setSort]=useState("nickname");
  const [showExcluded,setShowExcluded]=useState(false);
  const [finalError,setFinalError]=useState("");
  const apply=(value:ManualEvent, preferred?:string, resetReview=true)=>{
    cancelTimer();explicitRows.current.clear();setSaveState("idle");setSaveError("");setFinalError("");setEditor(value);setAddingSession(false);
    const session=value.sessions.find(s=>s.id===preferred) ?? value.sessions[0] ?? null;
    // A targeted registration search belongs to the selected session only.
    // apply() also selects newly created sessions, bypassing switchSession().
    if(value.event_id!==editor?.event_id||session?.id!==draft?.id)setQuery("");
    setSelected(session?.id ?? "");setDraft(session);setDirty(false);setPaste("");
    if(resetReview){setReviewEpoch(v=>v+1);setReviewDirty(false);setPublicationMode(value.previous_publication?.mode??"auto");setRosterOverrides({});setExpectedRegistered("");}
  };
  useEffect(()=>{
    let active=true;
    const sameEvent=editor?.event_id===record.id&&editor?.status==="draft";
    setRefreshError("");
    api.eventEditor(groupId,record.id).then(v=>{
      if(!active)return;
      if(initialSessionId&&!v.sessions.some(s=>s.id===initialSessionId))throw new Error("Linked session no longer exists. Reload the calendar.");
      // Calendar additions request a new saved session, not a fresh review.
      apply(v,initialSessionId??selected,!sameEvent||v.status!=="draft");
      setRecovery(readRecovery(scope));setAppliedRequest(requestKey);
    }).catch(e=>{if(active)setRefreshError(e instanceof Error?e.message:"Unable to refresh the editor")});
    return ()=>{active=false};
  },[requestKey]);
  const singleReviewChanged=single&&editor?.status==="draft"&&(publicationChoice!==(editor.previous_publication?.mode??"auto")||expectedRegistered!==""||Object.keys(rosterOverrides).length>0);
  const checkpointScope=reviewStorageScope(reviewScope,record.alliance_id,record.occurred_on);
  const singleCheckpoint=useReviewCheckpoint(checkpointScope,"single",editor,{mode:publicationChoice,expectedRegistered,rosterOverrides},singleReviewChanged,single);
  const singleReviewPending=editor?.status==="draft"&&!!singleCheckpoint.pending;
  const singleReviewDirty=singleReviewChanged||singleReviewPending;
  const applySingleReview=(v:SingleReviewDraft)=>{setPublicationMode(v.mode);setExpectedRegistered(v.expectedRegistered);setRosterOverrides(v.rosterOverrides)};
  const resetSingleReview=()=>{singleCheckpoint.discard();applySingleReview({mode:editor?.previous_publication?.mode??"auto",expectedRegistered:"",rosterOverrides:{}})};
  const clearPublishedReview=()=>{clearReviewCheckpoint(checkpointScope,single?"single":bear?"bear":"legions");removeRecovery(scope)};
  const checkOtherGuards=useNavigationGuard(dirty||!!paste.trim()||!!recovery,operationBusy);
  useNavigationGuard(singleReviewDirty,false,reviewScope);
  useEffect(()=>{onEditingChange?.(dirty||busy||pendingOcr||(!calendarMode&&(reviewDirty||singleReviewDirty))||!!paste.trim()||saveState==="conflict");return ()=>onEditingChange?.(false);},[dirty,busy,pendingOcr,reviewDirty,singleReviewDirty,paste,saveState,onEditingChange,calendarMode]);
  const run=async(action:()=>Promise<void>)=>{
    if(operation.current)return;
    operation.current=true;cancelTimer();setBusy(true);setError("");setMessage("");
    try{await action()}catch(e){
      const reason=e instanceof Error?e.message:"Request failed";
      setError(reason);
      if(saveFailureKind(e)==="conflict"){setSaveState("conflict");setSaveError(reason)}
    }finally{operation.current=false;setBusy(false)}
  };
  const editable=editor?.status==="draft";
  // Synchronous tab-local checkpoint after each committed input change; no network write.
  useLayoutEffect(()=>{
    if(!editable||!draft||recovery||editor?.event_id!==record.id||appliedRequest!==requestKey)return;
    if(dirty||paste.trim()){
      setRecoveryWarning(!writeRecovery({version:1,scope,savedAt:Date.now(),session:draft,dirty,explicit:[...explicitRows.current],paste,pasteKind,stage:foundryStage}));
    }else{removeRecovery(scope);setRecoveryWarning(false)}
  },[groupId,record.id,record.event_type,record.alliance_id,record.occurred_on,editable,draft,dirty,paste,pasteKind,foundryStage,recovery,appliedRequest,requestKey]);
  const restoreLocal=()=>{
    if(!recovery||!editor||operationBusy||!recoveryMatches(recovery,scope,editor))return;
    explicitRows.current=new Set(recovery.explicit);setSelected(recovery.session.id);setDraft(recovery.session);setDirty(recovery.dirty);setPaste(recovery.paste);setPasteKind(recovery.pasteKind);setFoundryStage(recovery.stage);setSaveState(recovery.dirty?"pending":"idle");setSaveError("");setRecovery(null);setMessage("Local draft restored. Review the values before publishing.");
  };
  const discardLocal=async()=>{
    if(!await confirmAction({title:"Discard local recovery?",message:"Remove the locally stored draft without changing server results?",confirmLabel:"Discard local draft",danger:true}))return;
    if(!removeRecovery(scope)){setError("Could not clear local recovery. Browser storage is unavailable.");return}
    setRecovery(null);setRecoveryWarning(false);
  };
  const change=(next:ManualSession)=>{
    if(legionBattle){
      next={...next,rows:next.rows.map(r=>{const normalized={...r,
        registration:r.registration==="not_registered"&&(!next.registration_complete||!next.roster_complete)?"unknown" as const:r.registration,
        attendance:!foundry&&r.attendance==="confirmed_absent"&&(!next.attendance_complete||!next.roster_complete)?"unknown" as const:r.attendance};return foundry?normalizeFoundryAttendance(normalized):normalized})};
    }
    if(operation.current||busy)return;
    setDraft(championship?invalidateChampionship(next):single?{...next,roster_complete:false,results_complete:false}:next);setDirty(true);
    if(saveState!=="conflict"){setSaveState("pending");setSaveError("")}
  };
  const add=(player:Player)=>{
    if(!draft||draft.rows.some(r=>r.fid===player.fid))return;
    explicitRows.current.add(player.fid);
    change({...draft,roster_complete:false,rows:[...visibleRows,blank(player)].map(r=>({...r,eligibility:r.eligibility==="no_duty"?"no_duty":"unknown",registration:r.registration==="not_registered"?"unknown":r.registration,attendance:!foundry&&r.attendance==="confirmed_absent"?"unknown":r.attendance}))});
  };
  useEffect(()=>{
    let active=true;
    (async()=>{
      const items:Player[]=[];
      for(let offset=0;;offset+=100){
        const result=await api.players(groupId,"","nickname","asc",{mode:"all"},100,offset,true);
        items.push(...result.items);
        if(items.length>=result.total || !result.items.length)break;
      }
      const tracked=new Set<string>();
      if(single){
        for(let offset=0;;offset+=100){
          const result=await api.players(groupId,"","nickname","asc",{mode:"tracked"},100,offset);
          for(const player of result.items)tracked.add(player.fid);
          if(offset+result.items.length>=result.total||!result.items.length)break;
        }
      }
      if(active){setCandidates(items);setTrackedIds(tracked);setLoaded(true)}
    })().catch(e=>{if(active)setError(e instanceof Error?e.message:"Unable to load roster")});
    return ()=>{active=false};
  },[groupId,single]);
  const blank=(p:Player):ManualRow=>({fid:p.fid,nickname:p.nickname??p.fid,eligibility:"unknown",registration:"unknown",role:null,registered_by:null,attendance:"unknown",metrics:{}});
  const historical=editor?.historical_homes??{};
  const historicalConflicts=new Set(editor?.historical_conflicts??[]);
  const previousComplete=editor?.previous_publication?.mode==="complete";
  const priorRoster=new Set(editor?.previous_publication?.roster??[]);
  const currentRoster=candidates.filter(p=>historical[p.fid]===record.alliance_id||!historical[p.fid]&&p.primary_alliance_id===record.alliance_id&&p.group_status==="active");
  const suggestedPlayers=previousComplete?candidates.filter(p=>priorRoster.has(p.fid)||currentRoster.some(c=>c.fid===p.fid)):currentRoster;
  const visibleRows=draft?[...draft.rows,...(editable&&!draft.roster_complete?suggestedPlayers.filter(p=>!draft.rows.some(r=>r.fid===p.fid)).map(blank):[])]:[];
  const excludedRows=bear?visibleRows.filter(r=>historical[r.fid]&&historical[r.fid]!==record.alliance_id):[];
  const excludedIds=new Set(excludedRows.map(r=>r.fid));
  const displayRows=showExcluded?visibleRows:visibleRows.filter(r=>!excludedIds.has(r.fid));
  const proposedIds=new Set(currentRoster.map(p=>p.fid));
  const allowedRoster=(fid:string)=>trackedIds.has(fid)&&!historicalConflicts.has(fid)&&(!historical[fid]||historical[fid]===record.alliance_id);
  const reviewedRoster=visibleRows.filter(r=>championship
    ? rosterOverrides[r.fid]??(previousComplete?priorRoster.has(r.fid):allowedRoster(r.fid)&&(proposedIds.has(r.fid)||r.eligibility==="confirmed"||r.eligibility==="no_duty"||r.registration==="registered"||r.registration==="excused"))
    : rosterOverrides[r.fid]??(previousComplete?priorRoster.has(r.fid):allowedRoster(r.fid)&&(publicationChoice==="auto"?(historical[r.fid]===record.alliance_id||r.eligibility==="confirmed"||r.eligibility==="no_duty"):proposedIds.has(r.fid)||r.eligibility==="confirmed"||r.eligibility==="no_duty"))).map(r=>r.fid);
  const invalidRoster=[...new Set([...reviewedRoster.filter(fid=>!allowedRoster(fid)),...Object.keys(rosterOverrides).filter(fid=>rosterOverrides[fid]&&!visibleRows.some(r=>r.fid===fid))])];
  const reviewedIds=new Set(reviewedRoster);
  const fullChampSummary=championshipSummary(visibleRows.filter(r=>reviewedIds.has(r.fid)),true);
  const scoredRows=visibleRows.filter(r=>r.metrics.points!==undefined);
  const missingScores=visibleRows.filter(r=>reviewedIds.has(r.fid)&&r.eligibility!=="no_duty"&&r.metrics.points===undefined);
  const outsideEvidence=visibleRows.filter(r=>!reviewedIds.has(r.fid)&&(championship?r.registration==="registered"&&r.eligibility!=="no_duty":r.metrics.points!==undefined));
  const registrationCountWarning=expectedRegistered!==""&&Number(expectedRegistered)!==fullChampSummary.registered
    ? t("Game shows {expected} registered, but {recorded} are marked in the event roster.",{expected:expectedRegistered,recorded:fullChampSummary.registered}):"";
  const fullPublicationReady=reviewedRoster.length>0&&invalidRoster.length===0&&outsideEvidence.length===0&&(championship?(fullChampSummary.registered+fullChampSummary.excused>0||expectedRegistered==="0"):missingScores.length===0&&scoredRows.length>0);
  const publicationMode=championship?"complete":publicationChoice==="auto"?(fullPublicationReady?"complete":"partial"):publicationChoice;
  const partialPublicationReady=scoredRows.length>0;
  const showRosterReview=single&&publicationMode==="complete"&&(championship||publicationChoice!=="auto");
  const showRosterMembership=showRosterReview&&(!championship||showRosterColumn||outsideEvidence.length>0||invalidRoster.length>0);
  const materialize=(rows:ManualRow[])=>{if(draft)change({...draft,rows})};
  const patchVisible=(fid:string,patch:Partial<ManualRow>)=>{
    if(legionBattle&&draft){const previous=visibleRows.find(r=>r.fid===fid);const reg=("registration" in patch&&patch.registration!==previous?.registration)||("role" in patch&&patch.role!==previous?.role);const score="metrics" in patch&&JSON.stringify(patch.metrics)!==JSON.stringify(previous?.metrics);change({...draft,rows:visibleRows.map(r=>r.fid===fid?{...r,...patch}:r),registration_complete:reg?false:draft.registration_complete,results_complete:reg||score?false:draft.results_complete,attendance_complete:reg||score?false:draft.attendance_complete});return}
    materialize(visibleRows.map(r=>r.fid===fid?{...r,...patch}:r));
  };
  const regPatch=(row:ManualRow,checked:boolean):ManualRow=>({...row,registration:checked?"registered":"unknown",role:checked?row.role:null,registered_by:checked?row.registered_by:null,attendance:!checked&&row.attendance==="confirmed_absent"?"unknown":row.attendance});
  const bulk=(checked:boolean)=>{if(legionBattle&&draft){change({...draft,rows:visibleRows.map(r=>regPatch(r,checked)),registration_complete:false,results_complete:false,attendance_complete:false});return}materialize(visibleRows.map(r=>regPatch(r,checked)))};
  const metricPatch=(row:ManualRow,key:string,value:string):ManualRow=>{
    if(foundry&&key==="personal_points")return setFoundryPoints(row,value===""?undefined:Number(value));
    const metrics={...row.metrics};
    if(value==="")delete metrics[key];else metrics[key]=Number(value);
    return {...row,metrics};
  };
  const importPaste=()=>{
    if(!draft)return;
    setError("");setMessage("");
    const kind=definition.registration?(definition.battle?pasteKind:"registration"):"metrics";
    const rows=new Map(visibleRows.map(r=>[r.fid,r]));
    const pool=new Map(candidates.map(p=>[p.fid,blank(p)]));
    for(const r of rows.values())pool.set(r.fid,r);
    const normalized=(v:string)=>v.trim().normalize("NFC").toLocaleLowerCase();
    const errors:string[]=[];const seen=new Set<string>();
    const updates:ManualRow[]=[];
    for(const [index,line] of paste.split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const [name,...values]=line.split("\t").map(v=>v.trim());
      const exact=pool.get(name);
      const matches=exact?[exact]:[...pool.values()].filter(r=>normalized(r.nickname)===normalized(name));
      if(matches.length!==1){errors.push("Line "+(index+1)+": "+name+(matches.length?" is ambiguous; use ID":" not found"));continue}
      let row=matches[0];
      if(seen.has(row.fid)){errors.push("Line "+(index+1)+": duplicate player");continue}
      seen.add(row.fid);
      if(kind==="registration"){
        if(values.length){errors.push("Line "+(index+1)+": expected one name or ID");continue}
        row=regPatch(row,true);
      }else if(kind==="main"||kind==="substitute"){
        if(values.length){errors.push("Line "+(index+1)+": expected one name or ID");continue}
        row={...regPatch(row,true),role:kind};
      }else{
        const columns=definition.metrics;
        if(values.length!==columns.length||values.some(v=>!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))){errors.push("Line "+(index+1)+": expected "+columns.map(c=>c[1]).join(", "));continue}
        for(let i=0;i<columns.length;i++)row=metricPatch(row,columns[i][0],values[i]);
        if(!foundry&&definition.attendance&&values.some(v=>Number(v)>0))row={...row,attendance:"confirmed_present"};
      }
      updates.push(row);
    }
    if(errors.length){setError(errors.join("; "));return}
    if(!updates.length){setError("Paste at least one player.");return}
    for(const row of updates)rows.set(row.fid,row);
    change({...draft,...(legionBattle?{registration_complete:kind==="metrics"?draft.registration_complete:false,results_complete:false,attendance_complete:false}:{}),roster_complete:updates.some(r=>!visibleRows.some(v=>v.fid===r.fid))?false:draft.roster_complete,rows:[...rows.values()].map(r=>updates.some(u=>!visibleRows.some(v=>v.fid===u.fid))?{...r,eligibility:r.eligibility==="no_duty"?"no_duty":"unknown",registration:r.registration==="not_registered"?"unknown":r.registration,attendance:!foundry&&r.attendance==="confirmed_absent"?"unknown":r.attendance}:r)});setPaste("");setMessage("Imported "+updates.length+" players into draft. Review before publishing.");
  };
  const savePayload=draft?draftSavePayload(draft,editor?.sessions.find(s=>s.id===draft.id),explicitRows.current,record.event_type):null;
  const validation=savePayload?draftValidation(savePayload,record.event_type):"";
  const persist=async(manual=false)=>{
    if(!draft||!savePayload||!editable||recovery||externalBusy||appliedRequest!==requestKey)return null;
    if(saveState==="conflict")throw new Error("Reload the server draft before saving again.");
    // Explicit Save draft may include proposed roster rows for an officer
    // recording an empty ranking. Automatic saves never create those rows.
    const payload=manual?draftSavePayload({...draft,rows:visibleRows},editor?.sessions.find(s=>s.id===draft.id),new Set(visibleRows.map(r=>r.fid)),record.event_type):savePayload;
    const issue=draftValidation(payload,record.event_type);
    if(issue)throw new Error(issue);
    setSaveState("saving");setSaveError("");
    try{
      const value=await api.saveEventSession(groupId,record.id,draft.id,payload);
      const saved=value.sessions.find(s=>s.id===draft.id);
      if(!saved||saved.revision!==draft.revision+1||value.status!=="draft")throw new ApiRequestError("Session changed during saving; reload the editor.",409);
      // Do not call apply(): it resets paste and publication inputs.
      explicitRows.current.clear();setEditor(value);setDraft(saved);setDirty(false);setSaveState("saved");
      onSaved?.();if(manual)setMessage("Draft saved.");
      return value;
    }catch(e){
      setSaveState(saveFailureKind(e));setSaveError(e instanceof Error?e.message:"Unable to save draft");throw e;
    }
  };
  const save=async()=>{await persist(true)};
  useEffect(()=>{
    cancelTimer();
    if(!editable||!loaded||!dirty||busy||paste.trim()||validation||saveState!=="pending")return;
    timer.current=setTimeout(()=>{timer.current=null;void run(async()=>{await persist()})},AUTOSAVE_DELAY);
    return cancelTimer;
  },[draft,dirty,busy,loaded,editable,paste,validation,saveState]);
  const reloadDraft=async()=>{
    if(!await confirmAction({title:"Reload server draft?",message:"Discard local unsaved edits and load the latest stored event? Any screenshots are still only a local preview; check their results against the new draft before importing.",confirmLabel:"Reload draft",danger:true}))return;
    void run(async()=>{const value=await api.eventEditor(groupId,record.id);removeRecovery(scope);apply(value,selected,value.status!=="draft");setRecovery(null);setMessage("Server draft reloaded. Review retained choices against the current evidence.")});
  };
  const switchSession=(id:string,stage?:"registration"|"results",fid?:string)=>{
    if(busy||operation.current||!editor||paste.trim()||saveState==="conflict")return;
    if(id===selected){if(stage){setFoundryStage(stage);setPasteKind(stage==="results"?"metrics":"registration")}if(fid)setQuery(fid);return}
    if(pendingOcr){setError("Import or clear pending screenshots before switching sessions.");return;}
    if(!checkOtherGuards(reviewScope))return;
    const select=(value:ManualEvent)=>{
      const session=value.sessions.find(s=>s.id===id);
      if(!session)throw new Error("Session no longer exists; reload the event.");
      explicitRows.current.clear();setSelected(id);setDraft(session);setDirty(false);setSaveState("idle");setSaveError("");setQuery(fid??"");setAddingSession(false);
      if(stage){setFoundryStage(stage);setPasteKind(stage==="results"?"metrics":"registration")}
    };
    if(dirty){if(validation||saveState==="error")return;void run(async()=>{const value=await persist();if(value)select(value)})}
    else select(editor);
  };
  const importOcr=async(imported:ReviewRow[],info?:FoundryImportInfo,stage?:"registration"|"results")=>{
    if(!draft||!editable||!loaded||busy||operation.current||saveState==="conflict")throw new Error("Wait for the roster and draft to finish loading.");
    if(dirty||paste.trim())throw new Error("Save manual changes and finish or clear the pasted list before importing OCR results.");
    const rows=new Map(visibleRows.map(r=>[r.fid,r]));
    const pool=new Map(candidates.map(p=>[p.fid,blank(p)]));
    const seen=new Set<string>();
    let added=false,overwrites=0;
    for(const entry of imported){
      if(!entry.fid||seen.has(entry.fid)||!entry.include||!["exact","manual"].includes(entry.match))throw new Error("Review player matches before importing.");
      seen.add(entry.fid);
      const existing=rows.get(entry.fid);
      let row=existing??pool.get(entry.fid);
      if(!row)throw new Error("Player no longer belongs to this group.");
      if(!existing)added=true;
      if(record.event_type==="alliance_championship"){
        if(row.registration==="not_registered"||row.registration==="excused")overwrites++;
        row=regPatch(row,true);
      }else if(record.event_type==="bear_trap"){
        const damage=entry.damage;
        if(damage===undefined||!Number.isSafeInteger(damage)||damage<=0)throw new Error("Invalid damage.");
        if((row.metrics.damage!==undefined&&row.metrics.damage!==damage)||row.attendance==="confirmed_absent"||row.attendance==="excused")overwrites++;
        row={...row,attendance:"confirmed_present",metrics:{...row.metrics,damage}};
      }else if(legionBattle&&stage==="registration"){
        if(!entry.role)throw new Error("Confirm main/substitute role.");
        if(row.registration==="not_registered"||row.registration==="excused"||(row.role&&row.role!==entry.role))overwrites++;
        row={...regPatch(row,true),role:entry.role,registered_by:row.registered_by??"unknown"};
      }else if(legionBattle&&stage==="results"){
        const points=entry.points;
        if(points===undefined||!Number.isSafeInteger(points)||points<0)throw new Error("Invalid personal points.");
        if((row.metrics.personal_points!==undefined&&row.metrics.personal_points!==points)||(entry.rank!==undefined&&row.metrics.rank!==undefined&&row.metrics.rank!==entry.rank)||row.attendance==="excused"||row.attendance==="no_duty")overwrites++;
        row=foundry?setFoundryPoints(row,points):{...row,attendance:points>0?"confirmed_present":"unknown",metrics:{...row.metrics,personal_points:points}};
        if(entry.rank!==undefined)row={...row,metrics:{...row.metrics,rank:entry.rank}};
      }else if(record.event_type==="alliance_mobilization"){
        const {completed,total,points}=entry;
        if(completed===undefined||total===undefined||points===undefined||![completed,total,points].every(n=>Number.isSafeInteger(n)&&n>=0)||completed>total)throw new Error("Invalid missions or points.");
        if((row.metrics.points!==undefined&&row.metrics.points!==points)||(row.metrics.missions_completed!==undefined&&row.metrics.missions_completed!==completed))overwrites++;
        row={...row,metrics:{...row.metrics,missions_completed:completed,points}};
      }else throw new Error("Automatic import is not supported for this event.");
      rows.set(entry.fid,row);
    }
    const summaryOnly=stage==="results"&&!seen.size&&(canyon&&!!info?.canyon_summary||foundry&&foundryReportReady(info?.foundry_report));
    if(!seen.size&&!summaryOnly)throw new Error("No reviewed players to import.");
    if(foundry&&info?.foundry_report){
      const old=draft.foundry_details?.foundry_report;
      if(old){const merged=mergeFoundryReports([old,info.foundry_report]);if(!merged.conflicts.length&&merged.report)info={...info,foundry_report:merged.report};else throw new Error("The new Foundry report conflicts with the saved report. Review the existing report before importing.");}
    }
    if(legionBattle&&info&&Object.entries(info).some(([k,v])=>v!==undefined&&draft.foundry_details?.[k as keyof FoundryImportInfo]!=null&&JSON.stringify(draft.foundry_details?.[k as keyof FoundryImportInfo])!==JSON.stringify(v)))overwrites++;
    if(overwrites&&!await confirmAction({title:"Replace existing results?",message:"Replace existing results or registration for "+overwrites+" players?",confirmLabel:"Replace results",danger:true}))throw new Error("Import cancelled; existing results unchanged.");

    const nextRows=[...rows.values()].map(r=>added||championship?{...r,eligibility:r.eligibility==="no_duty"?"no_duty" as const:"unknown" as const,registration:r.registration==="not_registered"?"unknown" as const:r.registration,attendance:!foundry&&r.attendance==="confirmed_absent"?"unknown" as const:r.attendance}:r);
    const registrationImport=legionBattle&&stage==="registration";
    const mergedDetails={...draft.foundry_details,...Object.fromEntries(Object.entries(info??{}).filter(([,v])=>v!==undefined))};
    // Import remains a draft. Verify registration once here or together with both rankings at publication.
    const verified=false;
    const savedRows=registrationImport&&!verified?nextRows.map(r=>r.registration==="not_registered"?{...r,registration:"unknown" as const}:r):nextRows;
    if(operation.current)throw new Error("Another operation is in progress.");
    operation.current=true;cancelTimer();setBusy(true);setError("");setMessage("");
    try{
      const result=await api.saveEventSession(groupId,record.id,draft.id,{revision:draft.revision,roster_complete:added||championship?false:draft.roster_complete,registration_complete:registrationImport?verified:championship?false:draft.registration_complete,attendance_complete:legionBattle&&!summaryOnly?false:draft.attendance_complete,results_complete:legionBattle&&!summaryOnly?false:draft.results_complete,rows:summaryOnly?draft.rows:savedRows,...(legionBattle?{foundry_details:mergedDetails}:{})});
      apply(result,draft.id,false);onSaved?.();setMessage((summaryOnly?"Imported "+(canyon?"Canyon":"Foundry")+" battle summary and saved draft. ":"Imported "+seen.size+" players and saved draft. ")+(registrationImport?"Registration saved. Confirm both legions together at publication.":"Review before publishing."));
    }catch(e){if(saveFailureKind(e)==="conflict"){setSaveState("conflict");setSaveError(e instanceof Error?e.message:"Session changed")}throw e}finally{operation.current=false;setBusy(false)}
  };
  const available=(record.event_type==="bear_trap"?Array.from({length:30},(_,i)=>"trap_"+(i+1)):definition.keys).filter(k=>!editor?.sessions.some(s=>s.session_key===k));
  const selectField=(row:ManualRow,field:keyof typeof choices)=><select aria-label={row.nickname+" "+title(field)} value={row[field]??""} disabled={!editable||busy} onChange={e=>{
    const value=e.target.value;
    const patch={ [field]:value||null } as Partial<ManualRow>;
    if(!foundry&&field==="attendance"&&value==="confirmed_absent"&&(!draft?.roster_complete||!draft.attendance_complete||row.eligibility!=="confirmed")){setError("Use complete cycle publication to calculate absences from reviewed evidence.");return;}
    if(field==="attendance"&&value==="confirmed_absent"&&(foundry?!canMarkFoundryAbsent(row):Object.values(row.metrics).some(v=>v>0))){setError("A positive score conflicts with absence.");return;}
    if(field==="registration"&&value!=="registered"){patch.role=null;patch.registered_by=null}
    if(field==="role"&&value)patch.registration="registered";
    patchVisible(row.fid,patch);
  }}>{choices[field].map(v=><option key={v} value={v} disabled={editable&&field==="attendance"&&(v==="confirmed_absent"?(!foundry||!canMarkFoundryAbsent(row)):foundry&&v==="confirmed_present"&&!(row.metrics.personal_points>0))}>{v?title(v):"—"}</option>)}</select>;
  const jump=(id:string)=>()=>focusPublicationTarget(id);
  const reviewBlocker=():PublicationBlocker|undefined=>{
    if(saveState==="conflict")return {text:t("The draft changed elsewhere. Reload it to continue."),label:t("Go to draft conflict"),action:busy?undefined:jump("manual-draft-conflict")};
    if(busy||!loaded)return {text:t("Wait for the draft to finish loading or saving.")};
    if(validation&&(single||dirty))return {text:validation,label:t("Review player scores"),action:jump("manual-event-player-tools")};
    if(pendingOcr)return {text:t("Import or clear pending screenshots before publishing."),label:t("Review screenshots"),action:()=>{
      if(legionBattle){
        const registration=Object.keys(ocrPending).some(key=>key.endsWith('_registration"]'));
        const stage=registration?"registration":"results";
        setFoundryStage(stage);setPasteKind(registration?"registration":"metrics");
        requestAnimationFrame(()=>focusPublicationTarget(registration?"manual-ocr-registration":"manual-ocr-results"));
      }
      else focusPublicationTarget("manual-ocr-main");
    }};
    if(paste.trim())return {text:t("Import or clear the pasted list before publishing."),label:t("Open pasted list"),action:jump("manual-paste-list")};
    if(dirty&&!single)return {text:t("Save the draft before publishing."),label:t("Go to draft save"),action:jump("manual-battle-save")};
  };
  const sharedBlocker=reviewBlocker();
  const singleBlocker:PublicationBlocker|undefined=sharedBlocker??(
    singleReviewPending?{text:t("Restore or discard the saved publication review."),label:t("Open saved review"),action:jump("manual-single-recovery")}:
    (publicationMode==="complete"?!fullPublicationReady:!partialPublicationReady)?
      publicationMode==="complete"&&(invalidRoster.length>0||outsideEvidence.length>0)
        ?{text:t("Resolve the conflicting player records in the event roster."),label:t("Review event roster"),action:jump("manual-single-roster-issues")}:
      publicationMode==="complete"&&!reviewedRoster.length
        ?{text:t("Review a nonempty primary roster."),label:t("Open roster controls"),action:()=>{setShowRosterColumn(true);focusPublicationTarget("manual-event-player-tools")}}:
      championship
        ?{text:t("Mark a registration or explicitly confirm that nobody registered."),label:t("Confirm registration count"),action:jump("manual-registration-count")}:
        {text:t("Add the missing scores or publish recorded results only."),label:t("Review player scores"),action:jump("manual-event-player-tools")}
    :undefined
  );
  const publishSingle=async()=>{
    if(!draft||!single)return;
    if(pendingOcr||paste.trim()||singleReviewPending)throw new Error("Resolve pending evidence and local review before publishing.");
    const complete=publicationMode==="complete";
    if(complete?!fullPublicationReady:!partialPublicationReady)throw new Error("Resolve the publication review issues first.");
    const rows=previousComplete?draftSavePayload({...draft,rows:visibleRows},editor?.sessions.find(s=>s.id===draft.id),new Set([...explicitRows.current,...reviewedRoster]),record.event_type).rows:visibleRows;
    const result=await api.publishSingleEvent(groupId,record.id,{session_id:draft.id,revision:draft.revision,mode:publicationMode,rows,...(!complete&&previousComplete?{allow_downgrade:true}:{}),...(complete?{roster:reviewedRoster,...(championship?{expected_registered:fullChampSummary.registered}:{})}:{})});
    clearPublishedReview();apply(result,draft.id);onPublished();setMessage("Event published.");
  };
  const confirmSinglePublication=async()=>{
    const complete=publicationMode==="complete";
    const message=championship?t("Publish {registered} registered, {notRegistered} not registered, and {excused} excused?",fullChampSummary)
      : t(complete?"Confirm the event-date roster and publish the recorded scores.":"Publish the recorded scores only. Missing scores will remain unknown.");
    if(await confirmAction({title:t("Publish event?"),message:championship&&registrationCountWarning?registrationCountWarning+" "+message:message,confirmLabel:t("Confirm & publish")}))void run(publishSingle);
  };
  const openLegionBlock=(id:string,stage:"registration"|"results")=>switchSession(id,stage);
  const jumpToLegion=(id:string,stage:"registration"|"results",fid?:string)=>{
    switchSession(id,stage,fid);
    document.getElementById("legion-evidence")?.scrollIntoView({block:"start"});
  };
  return <section className="data-panel data-panel--page manual-editor">
    <div className="section-header"><div><h2>{calendarMode?t("Event data workspace"):t("Manual results")}</h2><p>{t(championship?"Mark registrations and exceptions, then publish.":"Session records, reviewed by an officer. Missing data remains unknown.")}</p></div></div>
    {error&&<div className="notice notice--error" role="alert">{displayError(error)}</div>}{message&&<div className="notice notice--success" role="status">{displayFeedback(message)}</div>}
    {refreshError&&<div role="alert" className="notice notice--error"><p>{displayError(refreshError)}</p><button type="button" className="button button--secondary" disabled={operationBusy||externalBusy} onClick={()=>setLoadAttempt(v=>v+1)}>{t("Retry loading editor")}</button></div>}
    {!editor&&!error&&!refreshError&&<p className="manual-help">{t("Loading editor…")}</p>}
    {editor&&recovery&&<section className="notice notice--error" aria-label={t("Local draft recovery")}><h3>{t("Local draft recovery")}</h3><p>{t("Unsaved changes from {date} · {session} · revision {revision}.",{date:new Date(recovery.savedAt).toLocaleString(),session:title(recovery.session.session_key),revision:recovery.session.revision})}</p><p>{t(recoveryMatches(recovery,scope,editor)?"Restore your local edits into the editor; normal validation and autosave still apply.":"The server event or session changed. This copy cannot be restored over newer data. Export it and reconcile manually.")}</p><div className="manual-controls"><button type="button" className="button button--primary" disabled={operationBusy||!recoveryMatches(recovery,scope,editor)} onClick={restoreLocal}>{t("Restore local draft")}</button><button type="button" className="button button--secondary" onClick={()=>{try{downloadRecovery(recovery)}catch{setError("Could not export local draft.")}}}>{t("Export local draft")}</button><button type="button" className="button button--quiet" onClick={()=>void discardLocal()}>{t("Discard local draft")}</button></div></section>}
    {recoveryWarning&&<p role="alert" className="manual-help">{t("Local recovery unavailable (storage disabled or draft too large). Save before leaving this page.")}</p>}
    {editor&&<>
    {editable&&draft&&<div className="draft-save-status" role="status" aria-label={t("Draft save status")}><strong>{t(saveState==="saving"?"Saving…":saveState==="conflict"?"Conflict — reload required":saveState==="error"?"Save failed":dirty&&validation?"Unsaved — correct invalid values":dirty&&paste.trim()?"Unsaved — finish or clear pasted list":dirty?"Unsaved changes · autosave pending":saveState==="saved"?"Saved":"Draft up to date")}</strong><span>{t("Changes are saved as a draft only.")}</span></div>}
    {editable&&draft&&saveState==="conflict"&&<div className="notice notice--error" role="alert"><p>{displayError(saveError)} {t("Your local edits have not been overwritten.")}</p>{draft&&<button type="button" className="button button--secondary" disabled={busy} onClick={()=>{try{downloadRecovery({version:1,scope,savedAt:Date.now(),session:draft,dirty,explicit:[...explicitRows.current],paste,pasteKind,stage:foundryStage})}catch{setError("Could not export local draft.")}}}>{t("Export conflicting draft")}</button>}<button id="manual-draft-conflict" type="button" className="button button--secondary" disabled={busy} onClick={()=>void reloadDraft()}>{t("Reload server draft")}</button></div>}
    {editable&&draft&&saveState==="error"&&<div className="notice notice--error" role="alert"><p>{displayError(saveError)}</p><button type="button" className="button button--secondary" disabled={busy||!!validation} onClick={()=>void run(async()=>{await persist()})}>{t("Retry save")}</button></div>}
    {editable&&draft&&dirty&&validation&&<p role="alert" className="manual-help">{validation}</p>}
    {editable&&pendingOcr&&<p role="status" className="manual-help">{t("Publication blocked: import or clear pending screenshots in every evidence block.")}</p>}
    {editable&&previousComplete&&<p className="manual-help">{t("Previously published as complete. The last reviewed roster is retained; selecting partial publication explicitly removes the complete-cycle claim.")}</p>}
    {bear&&editor.status==="published"&&<p className="manual-help">{t(editor.bear_cycle_complete?"Complete Bear cycle published.":"Partial Bear cycle published — missing attendance remains unknown.")}</p>}
    <div className="manual-session-section" id="manual-session-section" tabIndex={-1}>
      {!single&&<div className="manual-session-nav"><h3>{bear?t("Trap sessions"):t("Battle legions")}</h3><div className="manual-session-tabs" role="group" aria-label={t("Existing sessions")}>
        {legionBattle&&editable?<div className="legion-workspace-grid" role="group" aria-label={t("Battle evidence blocks")}>
          {definition.keys.map(key=>{const s=editor.sessions.find(item=>item.session_key===key);const status=legionReview(s,false,true);return <div className="legion-workspace-card" key={key}>
            <strong>{title(key)}</strong>
            {(["registration","results"] as const).map(stage=><button type="button" className="button button--quiet legion-workspace-block" key={stage} aria-label={title(key)+" · "+(stage==="registration"?t("Registration"):t("Battle results"))} aria-pressed={!!s&&selected===s.id&&foundryStage===stage} disabled={!s||busy||saveState==="conflict"||dirty&&s.id!==selected&&(!!validation||saveState==="error")||!!paste.trim()&&(s.id!==selected||foundryStage!==stage)} onClick={()=>s&&openLegionBlock(s.id,stage)}><span>{stage==="registration"?t("Registration"):t("Battle results")}</span><small className={(stage==="registration"?status.registrationReady:status.rankingReady)?"legion-ready":"legion-pending"}>{displayReview(stage==="registration"?status.registration:status.ranking)}</small></button>)}
          </div>})}
        </div>:editor.sessions.map(s=><button key={s.id} type="button" className="button button--quiet manual-session-tab" disabled={busy||saveState==="conflict"||!!paste.trim()||dirty&&(!!validation||saveState==="error")} aria-pressed={selected===s.id} onClick={()=>switchSession(s.id)}>{title(s.session_key)}{legionBattle&&" · "+(s.registration_complete?t("Registration verified"):t("Registration pending"))}{bear&&" · "+(hosts.find(a=>a.id===s.host_alliance_id)?.tag??"—")+" · "+s.rows.filter(bearPresent).length+" recorded"}</button>)}
        {editable&&!calendarMode&&available.length>0&&editor.sessions.length>0&&<button type="button" className="button button--secondary manual-add-session" disabled={busy||dirty||saveState==="conflict"||!!paste.trim()} aria-expanded={addingSession} onClick={()=>setAddingSession(v=>!v)}><Plus size={16}/>{t("Add {session}",{session:translateLabel(sessionNoun)})}</button>}
      </div></div>}
      {editable&&!calendarMode&&available.length>0&&(addingSession||!editor.sessions.length)&&<div className="manual-create-session">
        <div className="manual-create-heading"><div><h3>{single?t("Initialize results"):t("New {session}",{session:translateLabel(sessionNoun)})}</h3><p>{t("Set the details for the new session.")}</p></div>{editor.sessions.length>0&&<button type="button" className="button button--quiet" aria-label={t("Cancel new session")} disabled={busy} onClick={()=>setAddingSession(false)}><X size={16}/>{t("Cancel")}</button>}</div>
        <div className="manual-session-fields">
          {!single&&<label>{t(bear?"Trap number":"Legion number")}<select aria-label={t(bear?"Trap number":"Legion number")} value={available.includes(sessionKey)?sessionKey:available[0]} onChange={e=>setSessionKey(e.target.value)} disabled={busy||dirty||saveState==="conflict"}>{available.map(k=><option key={k} value={k}>{title(k)}</option>)}</select></label>}
          {bear&&<label>{t("Host alliance")}<select aria-label={t("Host alliance")} value={host} onChange={e=>setHost(e.target.value)} disabled={busy||dirty||saveState==="conflict"}>{hosts.filter(a=>a.status==="active").map(a=><option key={a.id} value={a.id}>{a.tag} · {a.name}</option>)}</select></label>}
          <label>{t("Start UTC")}<input aria-label={t("Start UTC")} type="datetime-local" value={time} onChange={e=>setTime(e.target.value)} disabled={busy||dirty||saveState==="conflict"}/></label>
        </div>
        <button type="button" className="button button--primary" disabled={busy||dirty||saveState==="conflict"||!!paste.trim()||!time||(bear&&!hosts.some(a=>a.id===host&&a.status==="active"))} onClick={()=>{if(pendingOcr||!allowNavigation(undefined,reviewScope))return;void run(async()=>{const k=available.includes(sessionKey)?sessionKey:available[0];const v=await api.createEventSession(groupId,record.id,k,time+":00Z",bear?host:undefined);apply(v,v.sessions.find(s=>s.session_key===k)?.id,false)})}}>{single?t("Initialize results"):t("Add {session}",{session:title(available.includes(sessionKey)?sessionKey:available[0])})}</button>
      </div>}
      {draft&&<div className="manual-selected-session"><div><h3>{single?t("Selected results"):title(draft.session_key)}{bear&&" · "+(hosts.find(a=>a.id===draft.host_alliance_id)?.tag??"—")}</h3><p>{t("{date} UTC · {count} players",{date:draft.started_at.slice(0,16).replace("T"," "),count:visibleRows.length})}{!loaded&&editable?" · "+t("Loading roster…"):""}</p></div>
        {editable&&!calendarMode&&!single&&<button type="button" className="button button--quiet manual-delete-session" disabled={busy||dirty||saveState==="conflict"} onClick={async()=>{if(!pendingOcr&&allowNavigation(undefined,reviewScope)&&await confirmAction({title:t("Delete session?"),message:t("Delete this {session} and all its results?",{session:title(draft.session_key)}),confirmLabel:t("Delete session"),danger:true}))void run(async()=>{await api.manageEvent(groupId,record.id,{action:"delete_session",confirmed:true,session_id:draft.id});apply(await api.eventEditor(groupId,record.id),undefined,false)})}}><Trash2 size={15}/>{t("Delete {session}",{session:title(draft.session_key)})}</button>}
      </div>}
    </div>
    {draft&&<>
    {single&&editable&&<section className="manual-review" aria-label={t("Publication")}>
      <h3>{t(championship?"Registration summary":"Review & publish")}</h3>
      {(singleReviewPending||singleCheckpoint.warning||!championship)&&<div id="manual-single-recovery" tabIndex={-1}><ReviewRecoveryNotice pending={singleReviewPending} stale={singleCheckpoint.stale} warning={singleCheckpoint.warning} disabled={busy||!loaded} dirty={singleReviewChanged} onRestore={()=>{const v=singleCheckpoint.restore();if(v)applySingleReview(v)}} onDiscard={()=>{singleCheckpoint.discard()}} onReset={resetSingleReview}/></div>}
      <div id="manual-single-roster-issues" tabIndex={-1}>{championship?<><p role="status">{t("{registered} registered · {notRegistered} not registered · {excused} excused",fullChampSummary)}</p>
      <p className="manual-help">{t("Unmarked players in the event roster count as not registered. Mark excused players in the table.")}</p>
      {invalidRoster.length>0&&<div role="alert"><p>{t("Previous roster membership now conflicts for {players}. Review these players before complete publication.",{players:invalidRoster.join(", ")})}</p><button type="button" className="button button--quiet" disabled={busy||singleReviewPending} onClick={()=>setRosterOverrides(old=>({...old,...Object.fromEntries(invalidRoster.map(fid=>[fid,false]))}))}>{t("Remove conflicting roster entries")}</button></div>}
      {outsideEvidence.length>0&&<div role="alert"><p>{t("Registrations outside the event roster: {players}. Check the match or the event roster.",{players:outsideEvidence.map(r=>r.nickname).join(", ")})}</p>
        {outsideEvidence.map(r=><button type="button" key={r.fid} className="button button--quiet" disabled={busy} onClick={()=>{setQuery(r.fid);document.getElementById("manual-event-player-tools")?.scrollIntoView({block:"start"});}}>{t("Review {player}",{player:r.nickname})}</button>)}
      </div>}
      {registrationCountWarning&&<p role="status">{registrationCountWarning}</p>}
      <button type="button" className="button button--quiet" aria-pressed={showRosterMembership} disabled={busy||!loaded||outsideEvidence.length>0||invalidRoster.length>0} onClick={()=>setShowRosterColumn(v=>!v)}>{t("Adjust event roster")}</button>
      <details id="manual-registration-count"><summary>{t("Registration count check (optional)")}</summary><label>{t("Registered in game")}<input type="number" min={0} max={500} step={1} value={expectedRegistered} placeholder={String(fullChampSummary.registered)} disabled={busy||singleReviewPending} onChange={e=>setExpectedRegistered(e.target.value)}/></label></details>
      </>:<>
      <p role="status">{t("{recorded} recorded scores · {missing} without scores",{recorded:scoredRows.length,missing:visibleRows.length-scoredRows.length})}</p>
      <p>{t(publicationChoice==="auto"?(publicationMode==="complete"?"All planned lists recorded. Publish to calculate attendance automatically.":"Waiting for all planned lists. Missing results are not absences."):"Manual publication mode")}</p>
      <details open={publicationChoice!=="auto"?true:undefined}><summary>{t("Advanced settings")}</summary><fieldset disabled={busy||!loaded||singleReviewPending}><legend>{t("Publication")}</legend>
        <label><input type="radio" name="single-publication" checked={publicationMode==="partial"} onChange={()=>setPublicationMode("partial")}/> {t("Publish recorded results")}</label>
        <p className="manual-help">{previousComplete&&publicationMode==="partial"?t("This replaces the previous complete publication with partial evidence. "):""}{t("Missing scores remain unknown.")}</p>
        <label><input type="radio" name="single-publication" checked={publicationMode==="complete"} onChange={()=>setPublicationMode("complete")}/> {t("Publish complete results")}</label>
        {publicationChoice!=="auto"&&<button type="button" className="button button--quiet" onClick={()=>setPublicationMode("auto")}>{t("Use automatic publication mode")}</button>}
      </fieldset></details>
      {publicationMode==="complete"&&<>
        <p>{t("Review the event-date roster using the table below. The proposed roster is not historical proof. Only tracked primary players without a known conflicting home can be included.")}</p>
        <p role="status">{t("{count} reviewed players",{count:reviewedRoster.length})}{" · "}{t("{count} missing eligible scores",{count:missingScores.length})}</p>
        {invalidRoster.length>0&&<div role="alert"><p>{t("Previous roster membership now conflicts for {players}. Review these players before complete publication.",{players:invalidRoster.join(", ")})}</p><button type="button" className="button button--quiet" disabled={busy||singleReviewPending} onClick={()=>setRosterOverrides(old=>({...old,...Object.fromEntries(invalidRoster.map(fid=>[fid,false]))}))}>{t("Remove conflicting roster entries")}</button></div>}
        {outsideEvidence.length>0&&<p role="alert">{t("{n} players with recorded evidence are outside the reviewed roster. Resolve the roster or publish partial results: {players}.",{n:outsideEvidence.length,players:outsideEvidence.map(r=>r.nickname).join(", ")})}</p>}
        {missingScores.length>0&&<p className="manual-help">{t("Enter actual points for every eligible player or publish recorded results. Missing scores never become zero.")}</p>}
        <p className="manual-help">{t("By publishing complete results, you confirm the event-date roster and the complete results list.")}</p>
      </>}
      </>}
      </div>
      <PublicationReadiness blocker={singleBlocker}/>
      <div className="manual-controls"><button className="button button--secondary" disabled={busy||!loaded||saveState==="conflict"||!!validation||!visibleRows.length} onClick={()=>void run(save)}>{t("Save draft")}</button><button className="button button--primary" disabled={!!singleBlocker} onClick={()=>void confirmSinglePublication()}>{t("Publish event")}</button>{dirty&&<span>{t("Unsaved changes")}</span>}</div>
    </section>}
    {editable&&<><div className="manual-player-tools" id="manual-event-player-tools" tabIndex={-1}>
      <h3>{t("Player tools")}</h3><div className="manual-session-fields"><label>{t("Find player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Name or ID")}/></label>
      <label>{t("Sort")}<select aria-label={t("Sort")} value={sort} onChange={e=>setSort(e.target.value)}><option value="nickname">{t("Name")}</option>{definition.metrics.map(([key,label])=><option key={key} value={key}>{translateLabel(label)} ({t("highest first")})</option>)}</select></label></div>
      {definition.registration&&<div className="manual-bulk-actions"><button className="button button--quiet" disabled={busy||!loaded} onClick={()=>bulk(true)}>{t("Register all")}</button><button className="button button--quiet" disabled={busy||!loaded} onClick={()=>bulk(false)}>{t("Clear registrations")}</button><span>{t("{count} registered",{count:visibleRows.filter(r=>r.registration==="registered").length})}</span></div>}
    </div>
    {legionBattle?<div className="manual-review" id="legion-evidence"><h3>{title(draft.session_key)} · {foundryStage==="registration"?t("Registration"):t("Battle results")}</h3><p>{t("Import or enter the evidence below. Both legions are confirmed together at publication.")}</p>
    <div id="manual-ocr-registration" tabIndex={-1} role="region" aria-label={t("Registration import")} hidden={foundryStage!=="registration"}><ScreenshotImport key={draft.id+":registration"} groupId={groupId} eventId={record.id} sessionId={draft.id} disabled={busy||!loaded||saveState==="conflict"||!!paste.trim()||dirty||foundryStage!=="registration"} onBusy={setBusy} onPendingChange={onOcrPending} eventType={canyon?"canyon_registration":"foundry_registration"} sessionKey={draft.session_key} players={candidates} eventScope={{primaryId:record.alliance_id,homes:historical,conflicts:historicalConflicts}} onImport={(rows,info)=>importOcr(rows,info,"registration")}/>
    <div className="manual-controls">{(["main_count","substitute_count"] as const).map(k=><label key={k}>{k==="main_count"?t("Combatants in mail"):t("Substitutes in mail")}<input type="number" min={0} max={k==="main_count"?30:10} step={1} disabled={busy} value={draft.foundry_details?.[k]??""} onChange={e=>change({...draft,registration_complete:false,results_complete:false,attendance_complete:false,foundry_details:{...draft.foundry_details,[k]:e.target.value===""?undefined:Number(e.target.value)}})}/></label>)}</div>
    <p>{t("{main} main · {sub} substitutes · {unknown} unresolved roles",{main:visibleRows.filter(r=>r.registration==="registered"&&r.role==="main").length,sub:visibleRows.filter(r=>r.registration==="registered"&&r.role==="substitute").length,unknown:visibleRows.filter(r=>r.registration==="registered"&&!r.role).length})}</p>
    <p className="manual-help">{draft.registration_complete?t("Registration verified."):registrationCountsMatch(visibleRows,draft.foundry_details,true)?t("Registration list recorded. Counts are calculated automatically."):t("Check conflicting counts or unresolved roles.")}</p></div>
    {foundryStage==="results"&&legionRegistrationConflicts([draft]).length>0&&<div className="notice notice--error" role="alert"><p>{t("Battle results without registration. Check the original registration screenshots before correcting:")}</p>{legionRegistrationConflicts([draft]).map(issue=><p key={issue.fid}>{issue.nickname} (FID {issue.fid}) · {title(issue.sessionKey)} <button type="button" className="button button--quiet" disabled={busy||!!paste.trim()||saveState==="conflict"} onClick={()=>jumpToLegion(issue.sessionId,"registration",issue.fid)}>{t("Review registration")}</button></p>)}</div>}
    <div id="manual-ocr-results" tabIndex={-1} role="region" aria-label={t("Battle results import")} hidden={foundryStage!=="results"}>{<ScreenshotImport key={draft.id+":results"} groupId={groupId} eventId={record.id} sessionId={draft.id} disabled={busy||!loaded||saveState==="conflict"||!!paste.trim()||dirty||foundryStage!=="results"} onBusy={setBusy} onPendingChange={onOcrPending} eventType={canyon?"canyon_results":"foundry_results"} sessionKey={draft.session_key} players={candidates} eventScope={{primaryId:record.alliance_id,homes:historical,conflicts:historicalConflicts}} onImport={(rows,info)=>importOcr(rows,info,"results")}/>}
    {foundry&&<><p className="manual-help">{t("Battle details in the draft. Recognized values are applied here only after Review & import succeeds.")}</p><div className="manual-controls"><label>{t("Battle outcome")}<select value={draft.foundry_details?.outcome??""} disabled={busy} onChange={e=>change({...draft,foundry_details:{...draft.foundry_details,outcome:(e.target.value||undefined) as FoundryImportInfo["outcome"]}})}><option value="">{t("Unknown")}</option><option value="victory">{t("Victory")}</option><option value="defeat">{t("Defeat")}</option></select></label>{(["own_score","opponent_score","opponent_state","opponent_tag","opponent_name"] as const).map(k=><label key={k}>{translateLabel(k.replaceAll("_"," "))}<input type={k.endsWith("_score")?"number":"text"} min={0} value={draft.foundry_details?.[k]??""} disabled={busy} onChange={e=>change({...draft,foundry_details:{...draft.foundry_details,[k]:e.target.value===""?undefined:k.endsWith("_score")?Number(e.target.value):e.target.value}})}/></label>)}</div></>}
    {canyon&&draft.foundry_details?.canyon_summary&&<CanyonSummaryView summary={draft.foundry_details.canyon_summary}/>}
    {foundry&&draft.foundry_details?.foundry_report&&<FoundryReportView report={draft.foundry_details.foundry_report}/>}
    {foundry&&draft.foundry_details?.foundry_report&&<button type="button" className="button button--quiet" disabled={busy} onClick={async()=>{if(await confirmAction({title:"Remove Foundry report?",message:"Remove the reviewed report metadata and tally only? Personal results are unchanged.",confirmLabel:"Remove report",danger:true}))change({...draft,foundry_details:{...draft.foundry_details,foundry_report:undefined}})}}>{t("Remove Foundry report")}</button>}
    <p>{t("{positive} positive · {zero} explicit zero · {missing} selected without results · {unregistered} results without registration",{positive:visibleRows.filter(r=>(r.metrics.personal_points??0)>0).length,zero:visibleRows.filter(r=>r.metrics.personal_points===0).length,missing:visibleRows.filter(r=>r.registration==="registered"&&r.metrics.personal_points===undefined).length,unregistered:visibleRows.filter(r=>r.registration!=="registered"&&r.metrics.personal_points!==undefined).length})}</p>
    <p className="manual-help">{t("Ranking completeness is confirmed in the shared publication review. An actually empty ranking needs an explicit attestation there.")}</p></div>
    </div>:<div id="manual-ocr-main" tabIndex={-1}><ScreenshotImport key={groupId+":"+record.id+":"+draft.id} groupId={groupId} eventId={record.id} sessionId={draft.id} disabled={busy||!loaded||saveState==="conflict"||!!paste.trim()||dirty} onBusy={setBusy} onPendingChange={onOcrPending} eventType={record.event_type} sessionKey={draft.session_key} players={candidates} eventScope={{primaryId:record.alliance_id,homes:historical,conflicts:historicalConflicts}} bearScope={bear?{primaryId:record.alliance_id,homes:historical,conflicts:historicalConflicts}:undefined} onImport={importOcr} /></div>}
    <div className="manual-import" id="manual-paste-list" tabIndex={-1}>
      <div className="manual-import-heading"><h3>{t("Paste a list")}</h3><p className="manual-help">{t("Import a text or spreadsheet list into the selected session.")}</p></div>
      {definition.battle&&<label>{t("List type")}<select value={pasteKind} onChange={e=>setPasteKind(e.target.value)}><option value="registration">{t("Registered players")}</option><option value="main">{t("Main players")}</option><option value="substitute">{t("Substitutes")}</option><option value="metrics">{t("Personal points")}</option></select></label>}
      <p className="manual-help">{definition.registration&&(!definition.battle||pasteKind!=="metrics")?t("One player name or ID per line."):t("Paste spreadsheet columns separated by tabs: player name or ID, {metrics}. ",{metrics:definition.metrics.map(c=>translateLabel(c[1])).join(", ")})} {t("Exact matches only; ambiguous names require ID. No changes are applied if any line fails.")}</p>
      <textarea aria-label={t("Paste player list")} rows={4} disabled={busy} value={paste} onChange={e=>setPaste(e.target.value)} placeholder={t("Paste here…")}/>
      <div className="manual-controls"><button className="button button--secondary" disabled={busy||!loaded||!paste.trim()||saveState==="conflict"} onClick={importPaste}>{t("Import list")}</button>{paste.trim()&&<button type="button" className="button button--quiet" disabled={busy} onClick={()=>setPaste("")}>{t("Clear pasted list")}</button>}</div>
    </div>
    {query.trim()&&<div className="manual-controls">{candidates.filter(p=>!visibleRows.some(r=>r.fid===p.fid)&&((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.toLowerCase())).slice(0,15).map(p=><button className="button button--quiet" key={p.fid} disabled={busy} onClick={()=>add(p)}>{t("Add {player}",{player:p.nickname??p.fid})}</button>)}</div>}
    </>}
    {bear&&excludedRows.length>0&&<label className="manual-help"><input type="checkbox" checked={showExcluded} onChange={e=>setShowExcluded(e.target.checked)}/>{t("Show {count} non-primary historical players (raw trap evidence; excluded from managed analytics)",{count:excludedRows.length})}</label>}
    <div className="table-wrap"><table><thead><tr><th>{t("Player / ID")}</th>{definition.registration&&<th>{t("Registered")}</th>}{definition.battle&&<th>{t("Role")}</th>}{definition.attendance&&(bear||definition.battle||!editable)&&<th>{t("Attendance")}</th>}{definition.metrics.map(([k,l])=><th key={k}>{translateLabel(l)}</th>)}{legionBattle&&(!editable||foundryStage==="results")&&<th>{t("Rank (optional)")}</th>}{editable&&single&&showRosterMembership&&<th>{t("Event roster")}</th>}{editable&&showRosterReview&&<th>{t(championship?"Excused":"Roster exception")}</th>}</tr></thead><tbody>
    {displayRows.filter(r=>!query.trim()|| (r.nickname+" "+r.fid).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==="nickname"?a.nickname.localeCompare(b.nickname):(b.metrics[sort]??-1)-(a.metrics[sort]??-1)).map(row=><tr key={row.fid}><td>{row.nickname}<small className="table-subline mono">{row.fid}</small></td>
    {definition.registration&&<td><input type="checkbox" aria-label={row.nickname+" "+t("Registered")} checked={row.registration==="registered"} disabled={!editable||busy} onChange={e=>patchVisible(row.fid,{...regPatch(row,e.target.checked),...(championship&&e.target.checked&&row.eligibility==="no_duty"?{eligibility:"unknown" as const}:{})})}/>{championship?" "+t(row.eligibility==="no_duty"||row.registration==="excused"?"Excused / no duty":row.registration==="registered"?"Registered":(row.registration==="not_registered"||reviewedIds.has(row.fid))?"Not registered":"Unknown"):row.registration==="unknown"&&!editable?" "+t("Unknown"):row.registration==="excused"?" "+t("Excused"):""}</td>}
    {definition.battle&&<td>{selectField(row,"role")}</td>}
    {definition.attendance&&(bear||definition.battle||!editable)&&<td>{bear&&editable?<select aria-label={row.nickname+" "+t("Attendance")} value={row.attendance} disabled={busy} onChange={e=>patchVisible(row.fid,{attendance:e.target.value as ManualRow["attendance"],...(e.target.value==="confirmed_present"&&row.eligibility==="no_duty"?{eligibility:"unknown" as const}:{})})}><option value="unknown">{t("Unknown")}</option><option value="confirmed_present">{t("Present")}</option>{!["unknown","confirmed_present"].includes(row.attendance)&&<option value={row.attendance} disabled>{title(row.attendance)} ({t("legacy")})</option>}</select>:selectField(row,"attendance")}</td>}
    {definition.metrics.map(([key,label])=><td key={key}><input type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1} aria-label={row.nickname+" "+translateLabel(label)} disabled={!editable||busy} value={row.metrics[key]??""} onChange={e=>{const next=metricPatch(row,key,e.target.value);if(!foundry&&definition.attendance&&Number(e.target.value)>0)next.attendance="confirmed_present";patchVisible(row.fid,next)}}/></td>)}
    {legionBattle&&(!editable||foundryStage==="results")&&<td><input type="number" min={1} max={40} step={1} aria-label={row.nickname+" "+t("Rank")} value={row.metrics.rank??""} disabled={!editable||busy} onChange={e=>patchVisible(row.fid,metricPatch(row,"rank",e.target.value))}/></td>}
    {editable&&single&&showRosterMembership&&<td><input type="checkbox" aria-label={t("{player} in event roster",{player:row.nickname})} checked={reviewedIds.has(row.fid)} disabled={busy||singleReviewPending||!reviewedIds.has(row.fid)&&!allowedRoster(row.fid)} onChange={e=>setRosterOverrides(old=>({...old,[row.fid]:e.target.checked}))}/></td>}
    {editable&&showRosterReview&&<td>{championship?<input type="checkbox" aria-label={t("{player} excused",{player:row.nickname})} checked={row.registration==="excused"||row.eligibility==="no_duty"} disabled={busy||singleReviewPending||(!reviewedIds.has(row.fid)&&row.registration!=="excused"&&row.eligibility!=="no_duty")} onChange={e=>patchVisible(row.fid,{...regPatch(row,false),eligibility:"unknown",registration:e.target.checked?"excused":"unknown"})}/>:<label><input type="checkbox" checked={row.eligibility==="no_duty"} disabled={busy||singleReviewPending||single&&!reviewedIds.has(row.fid)} onChange={e=>patchVisible(row.fid,{eligibility:e.target.checked?"no_duty":draft.roster_complete?"confirmed":"unknown",registration:championship&&row.eligibility==="no_duty"&&!e.target.checked&&row.registration==="excused"?"unknown":championship&&e.target.checked&&row.registration==="registered"?"excused":row.registration==="not_registered"?"unknown":row.registration,registered_by:championship&&e.target.checked?null:row.registered_by,attendance:row.attendance==="confirmed_absent"?"unknown":row.attendance})}/>{t("Not eligible")}</label>}</td>}
    </tr>)}
    </tbody></table></div>
    {editable&&!single&&<><div className="manual-controls"><button id="manual-battle-save" className="button button--primary" disabled={busy||!loaded||saveState==="conflict"||!!validation||(!dirty&&draft.rows.length===0&&visibleRows.length===0)} onClick={()=>void run(save)}>{t("Save draft")}</button>{dirty&&<span>{t("Unsaved changes")}</span>}</div>
    </>}
    </>}
    {editable&&loaded&&legionBattle&&editor.sessions.length>0&&<AttendanceFinalReview key={reviewScope+":"+reviewEpoch} reviewScope={reviewScope} onReviewDirty={setReviewDirty} event={editor} candidates={candidates} allianceId={record.alliance_id} occurredOn={record.occurred_on} disabled={busy||dirty||pendingOcr||saveState==="conflict"||!loaded||!!paste.trim()} parentBlocker={sharedBlocker} hasUnsavedChanges={dirty||!!paste.trim()} publicationError={finalError} onEditLegion={jumpToLegion} onPublish={payload=>void run(async()=>{if(pendingOcr)throw new Error("Import or clear pending screenshots before publishing.");setFinalError("");try{apply(await api.publishLegionsEvent(groupId,record.id,payload),selected);clearPublishedReview();onPublished();setMessage(payload.mode==="complete"?"Event published with automatic attendance.":"Recorded battle results published.")}catch(e){setFinalError(e instanceof Error?e.message:"Publication failed");throw e}})}/>}
    {editable&&bear&&loaded&&hosts.length>0&&editor.bear_plan&&<BearCycleReview key={reviewScope+":"+reviewEpoch} reviewScope={reviewScope} onReviewDirty={setReviewDirty} event={editor} candidates={candidates} alliances={hosts} allianceId={record.alliance_id} occurredOn={record.occurred_on} disabled={busy||dirty||pendingOcr||saveState==="conflict"||!loaded||!!paste.trim()} parentBlocker={sharedBlocker} hasUnsavedChanges={dirty||!!paste.trim()} onPublish={payload=>void run(async()=>{if(pendingOcr)throw new Error("Import or clear pending screenshots before publishing.");apply(await api.publishBearEvent(groupId,record.id,payload),selected);clearPublishedReview();onPublished();setMessage(payload.mode==="complete"?"Bear cycle finalized and published.":"Recorded attendance published. Missing attendance remains unknown.")})}/>}

    </>}
  </section>;
}
