import {PublicationReadiness, focusPublicationTarget, type PublicationBlocker} from "./publication-readiness";
import {useActionDialog} from "../lib/action-dialog";
import {displayError,displayReview} from "../lib/i18n/errors";
import {t,translateLabel} from "../lib/i18n";
import {useEffect,useRef,useState} from "react";
import {useReviewCheckpoint,reviewStorageScope,type LegionReviewDraft} from "../lib/reviewCheckpoint";
import {ReviewRecoveryNotice} from "./ReviewRecoveryNotice";
import {useNavigationGuard} from "../lib/navigation-guard";
import type {LegionPublication,ManualEvent,Player} from "../lib/types";
import {legionCyclePreview,legionReview,legionRegistrationConflicts} from "../lib/foundryRegistration";

export function AttendanceFinalReview({event,candidates,allianceId,occurredOn,disabled:parentDisabled,parentBlocker,hasUnsavedChanges,publicationError,onEditLegion,onPublish,reviewScope,onReviewDirty}:{event:ManualEvent;candidates:Player[];allianceId:string;occurredOn:string;disabled:boolean;parentBlocker?:PublicationBlocker;hasUnsavedChanges?:boolean;publicationError?:string;onEditLegion:(id:string,stage:"registration"|"results",fid?:string)=>void;onPublish:(payload:LegionPublication)=>void;reviewScope:string;onReviewDirty:(dirty:boolean)=>void}){
 const {confirmAction}=useActionDialog(reviewScope);
 const historical=event.historical_homes??{};
 const conflicts=new Set(event.historical_conflicts??[]);
 const allowed=(fid:string)=>candidates.some(p=>p.fid===fid)&&!conflicts.has(fid)&&(!historical[fid]||historical[fid]===allianceId);
 const prior=event.completion??[];
 const suggested=candidates.filter(p=>allowed(p.fid)&&(historical[p.fid]===allianceId)).map(p=>p.fid);
 const selected=new Set(event.sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered").map(r=>r.fid)));
 const present=new Set(event.sessions.flatMap(s=>s.rows.filter(r=>r.metrics.personal_points>0).map(r=>r.fid)));
 const previouslyComplete=event.previous_publication?.mode==="complete";
 const priorRoster=event.previous_publication?.roster??prior.filter(r=>r.roster_member).map(r=>r.fid);
 const defaults:LegionReviewDraft={roster:[...new Set(previouslyComplete&&priorRoster.length?priorRoster:[...(prior.length?priorRoster:suggested),...selected].filter(allowed))],excused:prior.filter(r=>r.outcome==="excused").map(r=>r.fid),noDuty:prior.filter(r=>r.outcome==="no_duty").map(r=>r.fid),mode:previouslyComplete?"complete":"auto",emptyRankings:{}};
 const [roster,setRoster]=useState(defaults.roster);
 const [excused,setExcused]=useState(prior.filter(r=>r.outcome==="excused").map(r=>r.fid));
 const [noDuty,setNoDuty]=useState(prior.filter(r=>r.outcome==="no_duty").map(r=>r.fid));
 const [modeChoice,setMode]=useState<LegionReviewDraft["mode"]>(defaults.mode);
 const [emptyRankings,setEmptyRankings]=useState<Record<string,number>>({});
 const emptyConfirmed=(id:string)=>event.sessions.some(s=>s.id===id&&s.revision===emptyRankings[id]);
 const obsolete=Object.keys(emptyRankings).some(id=>!emptyConfirmed(id));
 const [query,setQuery]=useState("");
 const choices:LegionReviewDraft={roster,excused,noDuty,emptyRankings,mode:modeChoice};
 const fingerprint=JSON.stringify(choices);
 const initial=useRef(fingerprint);
 const dirty=initial.current!==fingerprint;
 const checkpoint=useReviewCheckpoint(reviewStorageScope(reviewScope,allianceId,occurredOn),"legions",event,choices,dirty);
 const disabled=parentDisabled||!!checkpoint.pending;
 const reviewDirty=dirty||!!checkpoint.pending;
 const applyChoices=(v:LegionReviewDraft)=>{setRoster(v.roster);setExcused(v.excused);setNoDuty(v.noDuty);setMode(v.mode);setEmptyRankings(v.emptyRankings)};
 const resetChoices=()=>{initial.current=JSON.stringify({roster:defaults.roster,excused:defaults.excused,noDuty:defaults.noDuty,emptyRankings:defaults.emptyRankings,mode:defaults.mode});checkpoint.discard();applyChoices(defaults)};
 useNavigationGuard(reviewDirty,false,reviewScope);
 useEffect(()=>{onReviewDirty(reviewDirty);return ()=>onReviewDirty(false)},[reviewDirty,onReviewDirty]);
 const name=(fid:string)=>candidates.find(p=>p.fid===fid)?.nickname??fid;
 const eligible=new Set(roster);
 const exceptions=excused.filter(f=>eligible.has(f)&&!present.has(f));
 const ineligible=noDuty.filter(f=>eligible.has(f)&&!present.has(f));
 const legions=["legion_1","legion_2"].map((key,i)=>{const session=event.sessions.find(s=>s.session_key===key);return {key,label:t(i===0?"Legion 1":"Legion 2"),session,...legionReview(session,!!session&&emptyConfirmed(session.id),true)}});
 const assigned=new Map<string,Set<string>>();
 for(const session of event.sessions)for(const r of session.rows)if(r.registration==="registered"||r.attendance==="confirmed_present"||r.metrics.personal_points>0){
   const keys=assigned.get(r.fid)??new Set<string>();keys.add(session.id);assigned.set(r.fid,keys);
 }
 const duplicateAssignments=[...assigned].filter(([,keys])=>keys.size>1).map(([fid])=>fid);
 const registrationConflicts=legionRegistrationConflicts(event.sessions);
 const evidenceReady=event.sessions.length===2&&legions.every(l=>l.registrationReady&&l.rankingReady)&&duplicateAssignments.length===0&&registrationConflicts.length===0;
 const missingSelected=[...new Set(event.sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered"&&!eligible.has(r.fid)&&!(r.metrics.personal_points>0)).map(r=>r.fid)))];
 const invalidRoster=roster.filter(f=>!allowed(f));
 const invalidExceptions=[...excused,...noDuty].filter(f=>eligible.has(f)&&present.has(f));
 const fullReady=evidenceReady&&roster.length>0&&!missingSelected.length&&!invalidRoster.length&&!invalidExceptions.length;
 const partialReady=duplicateAssignments.length===0&&registrationConflicts.length===0&&event.sessions.some(s=>event.event_type==="foundry"?(!!s.foundry_details?.outcome||s.rows.some(r=>r.metrics.personal_points!==undefined)):(s.attendance_complete||s.rows.some(r=>r.metrics.personal_points>0||r.attendance==="confirmed_present")));
 const mode=modeChoice==="auto"?(fullReady?"complete":"partial"):modeChoice;
 const summary=legionCyclePreview(event.sessions,roster,exceptions,ineligible,allianceId,historical,mode==="complete"&&fullReady,[...conflicts]);
 const previewReady=mode==="complete"&&fullReady;
 const firstLegionWithIncompleteEvidence=legions.find(l=>!l.registrationReady||!l.rankingReady);
 const open=(id:string)=>()=>focusPublicationTarget(id);
 const blocker:PublicationBlocker|undefined=parentBlocker??(
  checkpoint.pending?{text:t("Restore or discard the saved publication review."),label:t("Open saved review"),action:open("legion-review-recovery")}:
  duplicateAssignments.length?{text:t("A player is recorded in both legions."),label:t("Review conflicting players"),action:open("legion-duplicate-players")}:
  registrationConflicts.length?{text:t("Some battle results have no matching registration."),label:t("Review registration"),action:()=>onEditLegion(registrationConflicts[0].sessionId,"registration",registrationConflicts[0].fid)}:
  mode==="complete"&&!evidenceReady?
   {text:t("Complete registration and results for both legions."),label:t("Review legion evidence"),action:firstLegionWithIncompleteEvidence?.session?()=>onEditLegion(firstLegionWithIncompleteEvidence.session!.id,firstLegionWithIncompleteEvidence.registrationReady?"results":"registration"):open("manual-session-section")}:
  mode==="complete"&&!fullReady?{text:t("Check the event roster and exceptions before publishing."),label:t("Review event roster"),action:open("legion-roster-review")}:
  mode==="partial"&&!partialReady?{text:t("Record battle results before publishing."),label:t("Review legion evidence"),action:open("manual-session-section")}:
  undefined
 );
 const publish=()=>{if(disabled||(mode==="complete"?!fullReady:!partialReady))return;onPublish({mode,...(mode==="complete"?{automatic:true}:{}),...(previouslyComplete&&mode==="partial"?{allow_downgrade:true}:{}),revisions:Object.fromEntries(event.sessions.map(s=>[s.id,s.revision])),...(mode==="complete"?{roster,excused:exceptions,no_duty:ineligible,empty_rankings:legions.filter(l=>l.session&&l.canAttestEmpty&&emptyConfirmed(l.session.id)).map(l=>l.session!.id)}:{})})};
 const rosterRows=candidates.filter(p=>(allowed(p.fid)||eligible.has(p.fid))&&(query.trim()?((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.toLowerCase()):eligible.has(p.fid))).sort((a,b)=>(a.nickname??a.fid).localeCompare(b.nickname??b.fid));
 return <section className="manual-review legion-publication" aria-label={t("Battle publication")}>
   <div id="legion-review-recovery" tabIndex={-1}><ReviewRecoveryNotice pending={!!checkpoint.pending} stale={checkpoint.stale} warning={checkpoint.warning} disabled={parentDisabled} dirty={dirty} onRestore={()=>{const v=checkpoint.restore();if(v)applyChoices({...v,emptyRankings:checkpoint.stale?{}:v.emptyRankings})}} onDiscard={()=>{checkpoint.discard()}} onReset={resetChoices}/></div>
   <h3>{t("Review & publish")}</h3>
   <p>{t("Check both legions and the event-date roster ({date}). A proposed current roster is not historical proof.",{date:occurredOn})}</p>
   {duplicateAssignments.length>0&&<p id="legion-duplicate-players" tabIndex={-1} role="alert">{t("Players recorded in both legions: {players}. Correct registration and results before publishing.",{players:duplicateAssignments.map(name).join(", ")})}</p>}
   {registrationConflicts.length>0&&<div className="notice notice--error" role="alert" aria-label={t("Battle registration conflicts")}><p>{t("Publication blocked: verify these players against the original registration screenshots, then correct the registration or battle results.")}</p>{registrationConflicts.map(issue=><p key={issue.sessionId+":"+issue.fid}>{issue.nickname} (FID {issue.fid}) · {t(issue.sessionKey==="legion_1"?"Legion 1":"Legion 2")} <button type="button" className="button button--quiet" disabled={disabled} onClick={()=>onEditLegion(issue.sessionId,"registration",issue.fid)}>{t("Review registration")}</button></p>)}</div>}
   <div className="legion-evidence-list" role="group" aria-label={t("Legion evidence")}>{legions.map(l=><div className="legion-evidence-row" key={l.key}>
     <div className="legion-evidence-title"><strong>{l.label}</strong><small>{t("{count} positive scores",{count:l.present})}</small></div>
     <div><small>{t("Registration")}</small><span className={l.registrationReady?"legion-ready":"legion-pending"}>{displayReview(l.registration)}{l.session&&!l.registrationReady?" · "+t("Check counts / roles"):""}</span>{l.session&&<button type="button" className="button button--quiet" aria-label={t("{legion} edit registration",{legion:l.label})} disabled={disabled} onClick={()=>onEditLegion(l.session!.id,"registration")}>{t("Edit registration")}</button>}</div>
     <div><small>{t("Personal ranking")}</small><span className={l.rankingReady?"legion-ready":"legion-pending"}>{displayReview(l.ranking)}</span>{l.session&&<button type="button" className="button button--quiet" aria-label={t("{legion} edit results",{legion:l.label})} disabled={disabled} onClick={()=>onEditLegion(l.session!.id,"results")}>{t("Edit results")}</button>}</div>
     <div className="legion-evidence-action"><span className={l.registrationReady&&l.rankingReady?"legion-ready":"legion-pending"}>{l.registrationReady&&l.rankingReady?t("Ready"):t("Needs review")}</span></div>
   </div>)}</div>
   <p>{t(modeChoice==="auto"?(mode==="complete"?"All planned lists recorded. Publish to calculate attendance automatically.":"Waiting for all planned lists. Missing results are not absences."):"Manual publication mode")}</p>
   <details open={modeChoice!=="auto"?true:undefined}><summary>{t("Advanced settings")}</summary>  <fieldset disabled={disabled} className="legion-mode"><legend>{t("Publication")}</legend>
     <label><input type="radio" name="legion-publication" checked={mode==="partial"} onChange={()=>setMode("partial")}/> {t("Publish recorded results")}</label>
     <p>{previouslyComplete&&mode==="partial"?t("This removes the previous complete-cycle claim. "):""}{t(event.event_type==="foundry"?"Zero points and confirmed absences count as no-shows. Unreviewed players with no score stay unknown.":"No new automatic cycle absences. Previously verified per-legion evidence remains unchanged.")}</p>
     <label><input type="radio" name="legion-publication" checked={mode==="complete"} onChange={()=>setMode("complete")}/> {t("Publish complete battle")}</label>
     <p>{t("Confirm both registration lists, complete rankings and the historical roster.")}</p>
    {modeChoice!=="auto"&&<button type="button" className="button button--quiet" onClick={()=>setMode("auto")}>{t("Use automatic publication mode")}</button>}
   </fieldset></details>
   {mode==="complete"&&legions.filter(l=>l.session&&l.canAttestEmpty&&!l.session.results_complete).map(l=><label key={l.key}><input type="checkbox" checked={emptyConfirmed(l.session!.id)} disabled={disabled} onChange={e=>setEmptyRankings(old=>{const next={...old};if(e.target.checked)next[l.session!.id]=l.session!.revision;else delete next[l.session!.id];return next})}/>{t("{legion}: I verified the complete game ranking contains no personal scores.",{legion:l.label})}</label>)}
   <div className="bear-cycle-summary" role="status">{[[summary.registered.length,"Recorded unique registered"],[summary.present.length,"Recorded unique attendees"],[previewReady?summary.noShows.length:"—","Legion no-shows"],[previewReady?summary.notRegistered.length:"—","Not registered"],[previewReady?exceptions.length:"—","Excused"],[previewReady?ineligible.length:"—","No duty"]].map(([value,label])=><div className="bear-cycle-stat" key={label}><strong>{value}</strong><small>{translateLabel(String(label))}</small></div>)}</div>
   {previewReady?<><p>{t("Registration and attendance are unique per event across both legions. Each player can be assigned to only one legion.")}</p><details><summary>{t("Legion no-shows ({count})",{count:summary.noShows.length})}</summary><p>{summary.noShows.map(r=>name(r.fid)+" · "+translateLabel(r.session_key.replace("_"," "))).join(", ")||t("None")}</p></details><details><summary>{t("Not registered ({count})",{count:summary.notRegistered.length})}</summary><p>{summary.notRegistered.map(name).join(", ")||t("None")}</p></details></>:<p>{t("Missing registrations and attendance are not classified as new absences until the full evidence and roster are confirmed.")}</p>}
   {mode==="complete"&&<>
    <details id="legion-roster-review"><summary>{t("Roster & exceptions ({count})",{count:roster.length})}</summary>
     <p>{t("Review the actual event-date primary roster. Known non-primary and conflicting historical membership cannot be included.")}</p>
     <label>{t("Find roster player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or FID")}/></label>
     <div className="table-wrap"><table><thead><tr><th>{t("Player")}</th><th>{t("Event roster")}</th><th>{t("Excused")}</th><th>{t("No duty")}</th></tr></thead><tbody>{rosterRows.map(p=><tr key={p.fid}><td>{name(p.fid)}<small className="table-subline">{historical[p.fid]===allianceId?t("Historical primary"):t("Review eligibility")}</small></td>
     <td><input type="checkbox" aria-label={t("{player} in event roster",{player:p.fid})} checked={eligible.has(p.fid)} disabled={disabled||!eligible.has(p.fid)&&!allowed(p.fid)} onChange={e=>{setRoster(old=>e.target.checked?[...new Set([...old,p.fid])]:old.filter(f=>f!==p.fid));if(!e.target.checked){setExcused(old=>old.filter(f=>f!==p.fid));setNoDuty(old=>old.filter(f=>f!==p.fid))}}}/></td>
     <td><input type="checkbox" aria-label={t("{player} excused",{player:p.fid})} checked={excused.includes(p.fid)} disabled={disabled||!eligible.has(p.fid)||present.has(p.fid)&&!excused.includes(p.fid)} onChange={e=>{setExcused(old=>e.target.checked?[...new Set([...old,p.fid])]:old.filter(f=>f!==p.fid));setNoDuty(old=>old.filter(f=>f!==p.fid))}}/></td>
     <td><input type="checkbox" aria-label={t("{player} no duty",{player:p.fid})} checked={noDuty.includes(p.fid)} disabled={disabled||!eligible.has(p.fid)||present.has(p.fid)&&!noDuty.includes(p.fid)} onChange={e=>{setNoDuty(old=>e.target.checked?[...new Set([...old,p.fid])]:old.filter(f=>f!==p.fid));setExcused(old=>old.filter(f=>f!==p.fid))}}/></td></tr>)}</tbody></table></div>
    </details>
    {!!invalidRoster.length&&<div role="alert"><p>{t("Historical membership changed: {players}. Review the roster.",{players:invalidRoster.map(name).join(", ")})}</p><button type="button" className="button button--quiet" disabled={disabled} onClick={()=>{setRoster(old=>old.filter(f=>!invalidRoster.includes(f)));setExcused(old=>old.filter(f=>!invalidRoster.includes(f)));setNoDuty(old=>old.filter(f=>!invalidRoster.includes(f)))}}>{t("Remove conflicting roster entries")}</button></div>}
    {!!invalidExceptions.length&&<p role="alert">{t("Recorded attendance conflicts with prior exceptions: {players}. Review the exceptions.",{players:invalidExceptions.map(name).join(", ")})}</p>}
    {!evidenceReady&&<p role="status">{t("Both legions need saved registration counts and coherent personal rankings.")}</p>}
    {!!missingSelected.length&&<p role="alert">{t("Review selected non-attending players outside the roster: {players}.",{players:missingSelected.map(name).join(", ")})}</p>}
    {!roster.length&&<p role="alert">{t("Review a nonempty event roster.")}</p>}
   </>}
   {obsolete&&<p role="status">{t("A previously confirmed empty ranking changed. Recheck the affected ranking before complete publication.")}</p>}
   {hasUnsavedChanges&&<p role="status">{t("Save the current draft before publishing.")}</p>}
   {publicationError&&<div className="notice notice--error" role="alert">{displayError(publicationError)}</div>}
   <p>{t(mode==="complete"?"Confirming publishes both full lists and rankings and attests the reviewed event-date roster. Missing or zero points for selected players establish no-shows; no zero score is fabricated.":"Publish only the recorded evidence. Use complete publication when both legions and the historical roster are ready.")}</p>
   <PublicationReadiness blocker={blocker}/>
   <button type="button" className="button button--primary" disabled={disabled||(mode==="complete"?!fullReady:!partialReady)} onClick={async()=>{if(await confirmAction({title:t("Publish event?"),message:mode==="complete"?t("Publish {present} attendees, {absent} legion no-shows, {notRegistered} not registered, and {excused} excused?",{present:summary.present.length,absent:summary.noShows.length,notRegistered:summary.notRegistered.length,excused:exceptions.length}):t("Publish the recorded results only. Missing attendance will remain unknown."),confirmLabel:t("Confirm & publish")}))publish();}}>{mode==="complete"?t("Publish event"):t("Publish recorded results")}</button>
 </section>;
}
