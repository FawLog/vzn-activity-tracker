import {PublicationReadiness, focusPublicationTarget, type PublicationBlocker} from "./publication-readiness";
import {useActionDialog} from "../lib/action-dialog";
import {t,translateLabel} from "../lib/i18n";
import {displayReview,displayTrap} from "../lib/i18n/errors";
import {useEffect,useRef,useState} from "react";
import {useReviewCheckpoint,reviewStorageScope,type BearReviewDraft} from "../lib/reviewCheckpoint";
import {ReviewRecoveryNotice} from "./ReviewRecoveryNotice";
import {useNavigationGuard} from "../lib/navigation-guard";
import type {Alliance,BearPublication,ManualEvent,Player} from "../lib/types";
import {bearCycleSummary,bearPlanIssues,bearPresent,parseExpectedTraps,trapLabel} from "../lib/bearCycle";

export function BearCycleReview({event,candidates,alliances,allianceId,occurredOn,disabled:parentDisabled,parentBlocker,hasUnsavedChanges,onPublish,reviewScope,onReviewDirty}:{event:ManualEvent;candidates:Player[];alliances:Alliance[];allianceId:string;occurredOn:string;disabled:boolean;parentBlocker?:PublicationBlocker;hasUnsavedChanges:boolean;onPublish:(payload:BearPublication)=>void;reviewScope:string;onReviewDirty:(dirty:boolean)=>void}){
 const {confirmAction}=useActionDialog(reviewScope);
 const plan=event.bear_plan!;
 const known=Object.fromEntries(Object.entries(event.historical_homes??{}).filter(([,h])=>!!h));
 const conflicts=new Set(event.historical_conflicts??[]);
 const prior=event.completion??[];
 const [reviewed,setReviewed]=useState<Record<string,string>>(()=>Object.fromEntries(prior.filter(r=>r.home_alliance_id&&!known[r.fid]&&!conflicts.has(r.fid)).map(r=>[r.fid,r.home_alliance_id!])));
 const validHomeIds=new Set(alliances.map(a=>a.id));
 const homes={...Object.fromEntries(Object.entries(reviewed).filter(([fid,home])=>!conflicts.has(fid)&&validHomeIds.has(home))),...known};
 const present=new Set(event.sessions.flatMap(s=>s.rows.filter(bearPresent).map(r=>r.fid)));
 const previouslyComplete=event.previous_publication?.mode==="complete";
 const priorRoster=event.previous_publication?.roster??prior.filter(r=>r.roster_member).map(r=>r.fid);
 const defaultReviewed=Object.fromEntries(prior.filter(r=>r.home_alliance_id&&!known[r.fid]&&!conflicts.has(r.fid)).map(r=>[r.fid,r.home_alliance_id!]));
 const defaultHomes={...defaultReviewed,...known};
 const defaults:BearReviewDraft={reviewed:defaultReviewed,roster:[...new Set(previouslyComplete&&priorRoster.length?priorRoster:[...priorRoster,...candidates.filter(p=>known[p.fid]===allianceId).map(p=>p.fid)].filter(f=>!conflicts.has(f)&&(!defaultHomes[f]||defaultHomes[f]===allianceId)))],excused:prior.filter(r=>r.outcome==="excused").map(r=>r.fid),noDuty:prior.filter(r=>r.outcome==="no_duty").map(r=>r.fid),mode:previouslyComplete?"complete":"auto",adjustExpected:false,expectedInput:plan.expected_keys.map(k=>k.slice(5)).join(", ")};
 const [roster,setRoster]=useState<string[]>(defaults.roster);
 const [excused,setExcused]=useState(prior.filter(r=>r.outcome==="excused").map(r=>r.fid));
 const [noDuty,setNoDuty]=useState(prior.filter(r=>r.outcome==="no_duty").map(r=>r.fid));
 const [modeChoice,setMode]=useState<BearReviewDraft["mode"]>(defaults.mode);
 const [expectedInput,setExpectedInput]=useState(plan.expected_keys.map(k=>k.slice(5)).join(", "));
 const [adjustExpected,setAdjustExpected]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const [target,setTarget]=useState(allianceId);
 const [query,setQuery]=useState("");
 const expected=adjustExpected?parseExpectedTraps(expectedInput):plan.expected_keys;
 const summary=bearCycleSummary(event,allianceId,homes,roster,excused,noDuty);
 const name=(fid:string)=>candidates.find(p=>p.fid===fid)?.nickname??fid;
 const homeName=(id:string)=>id==='outside-tracked-alliances'?t("Outside tracked alliances"):alliances.find(a=>a.id===id)?.tag??id;
 const ordered=(fids:string[])=>[...fids].sort((a,b)=>name(a).localeCompare(name(b)));
 const autoIssues=bearPlanIssues(plan,event.sessions,expected);
 const autoReady=!autoIssues.length&&roster.length>0&&roster.every(f=>homes[f]===allianceId&&!conflicts.has(f)&&candidates.some(p=>p.fid===f))&&![...excused,...noDuty].some(f=>roster.includes(f)&&present.has(f));
 const mode=modeChoice==="auto"?(autoReady?"complete":"partial"):modeChoice;
 const relevant=new Set([...present,...(mode==="complete"?roster:[])]);
 const needsReview=ordered([...relevant].filter(f=>!known[f]));
 const assignable=needsReview.filter(f=>!conflicts.has(f));
 const selectedValid=selected.filter(f=>assignable.includes(f));
 const choices:BearReviewDraft={reviewed,roster,excused,noDuty,adjustExpected,expectedInput,mode:modeChoice};
 const fingerprint=JSON.stringify(choices);
 const initial=useRef(fingerprint);
 const dirty=initial.current!==fingerprint;
 const checkpoint=useReviewCheckpoint(reviewStorageScope(reviewScope,allianceId,occurredOn),"bear",event,choices,dirty);
 const disabled=parentDisabled||!!checkpoint.pending;
 const reviewDirty=dirty||!!checkpoint.pending;
 const applyChoices=(v:BearReviewDraft)=>{setReviewed(v.reviewed);setRoster(v.roster);setExcused(v.excused);setNoDuty(v.noDuty);setMode(v.mode);setAdjustExpected(v.adjustExpected);setExpectedInput(v.expectedInput)};
 const resetChoices=()=>{initial.current=JSON.stringify({reviewed:defaults.reviewed,roster:defaults.roster,excused:defaults.excused,noDuty:defaults.noDuty,adjustExpected:defaults.adjustExpected,expectedInput:defaults.expectedInput,mode:defaults.mode});checkpoint.discard();applyChoices(defaults)};
 useNavigationGuard(reviewDirty,false,reviewScope);
 useEffect(()=>{onReviewDirty(reviewDirty);return ()=>onReviewDirty(false)},[reviewDirty,onReviewDirty]);
 const setHome=(ids:string[],home:string)=>{
  const valid=ids.filter(f=>assignable.includes(f));
  setReviewed(old=>{const next={...old};for(const f of valid){if(home)next[f]=home;else delete next[f]}return next});
  if(home&&home!==allianceId){
   setRoster(old=>old.filter(f=>!valid.includes(f)));
   setExcused(old=>old.filter(f=>!valid.includes(f)));
   setNoDuty(old=>old.filter(f=>!valid.includes(f)));
  }
  setSelected([]);
 };
 const toggleRoster=(f:string,checked:boolean)=>{
  if(checked)setRoster(old=>[...new Set([...old,f])]);
  else {setRoster(old=>old.filter(x=>x!==f));setExcused(old=>old.filter(x=>x!==f));setNoDuty(old=>old.filter(x=>x!==f))}
 };
 const issues=bearPlanIssues(plan,event.sessions,expected);
 if(!roster.length)issues.push("Review a nonempty primary roster.");
 if(roster.some(f=>homes[f]!==allianceId||conflicts.has(f)||!candidates.some(p=>p.fid===f)))issues.push("Confirm primary home or remove every uncertain or conflicting roster member.");
 if([...excused,...noDuty].some(f=>roster.includes(f)&&present.has(f)))issues.push("Recorded attendance conflicts with a prior exception. Review the exceptions.");
 const rawIssues=summary.conflicts.length?"Positive evidence conflicts with a recorded exception: "+summary.conflicts.map(name).join(", ")+". Correct the session first.":"";
 const changedHomes=[...relevant].filter(f=>reviewed[f]&&(conflicts.has(f)||!validHomeIds.has(reviewed[f])||!!known[f]&&known[f]!==reviewed[f]));
 if(changedHomes.length)issues.push("Historical home changed for "+changedHomes.map(name).join(", ")+". Reconcile the previous review.");
 const ready=!!summary.present.size&&!rawIssues&&!changedHomes.length&&(mode==="partial"||!issues.length);
 const open=(id:string)=>()=>focusPublicationTarget(id);
 const blocker:PublicationBlocker|undefined=parentBlocker??(
  checkpoint.pending?{text:t("Restore or discard the saved publication review."),label:t("Open saved review"),action:open("bear-review-recovery")}:
  rawIssues?{text:displayReview(rawIssues),label:t("Review trap evidence"),action:open("manual-session-section")}:
  changedHomes.length?{text:t("Review changed alliance membership before publishing."),label:t("Review conflicting players"),action:open("bear-changed-homes")}:
  !summary.present.size?{text:t("Record actual participants before publication."),label:t("Review trap evidence"),action:open("manual-session-section")}:
  mode==="complete"&&!ready?{text:displayReview(issues[0]),label:autoIssues.length?t("Review trap evidence"):t("Review event roster"),action:open(autoIssues.length?"bear-trap-plan":"bear-roster-review")}:
  undefined
 );
 const publishedHomes=Object.fromEntries([...relevant].filter(f=>validHomeIds.has(homes[f])&&!conflicts.has(f)).map(f=>[f,homes[f]]));
 const publish=()=>{
  if(disabled||!ready)return;
  onPublish({mode,...(mode==="complete"&&modeChoice==="auto"?{automatic:true}:{}),...(previouslyComplete&&mode==="partial"?{allow_downgrade:true}:{}),revisions:Object.fromEntries(event.sessions.map(s=>[s.id,s.revision])),plan_revisions:plan.revisions,home_alliances:publishedHomes,...(mode==="complete"?{expected_keys:expected!,roster,excused:summary.exceptions,no_duty:summary.ineligible}:{})});
 };
 const planRows=[...new Set([...plan.expected_keys,...plan.slots.map(s=>s.key),...event.sessions.map(s=>s.session_key),...(expected??[])])].sort((a,b)=>Number(a.slice(5))-Number(b.slice(5)));
 const rosterRows=ordered([...new Set([...roster,...candidates.filter(p=>query.trim()&&(!known[p.fid]||known[p.fid]===allianceId)&&!conflicts.has(p.fid)&&(!homes[p.fid]||homes[p.fid]===allianceId)&&((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.toLowerCase())).map(p=>p.fid)])]).filter(f=>!query.trim()||(name(f)+" "+f).toLowerCase().includes(query.toLowerCase()));
 return <section className="manual-review bear-cycle-panel" aria-label={t("Bear cycle review")}>
  <div id="bear-review-recovery" tabIndex={-1}><ReviewRecoveryNotice pending={!!checkpoint.pending} stale={checkpoint.stale} warning={checkpoint.warning} disabled={parentDisabled} dirty={dirty} onRestore={()=>{const v=checkpoint.restore();if(v)applyChoices(v)}} onDiscard={()=>{checkpoint.discard()}} onReset={resetChoices}/></div>
  <h3>{t("Bear cycle — review & publish")}</h3>
  <p>{t("Cycle date: {date} UTC. Attendance is counted once across hosts. Damage is summed from recorded traps.",{date:occurredOn})}</p>
  <div className="legion-evidence-list" id="bear-trap-plan" tabIndex={-1} role="group" aria-label={t("Expected trap sessions")}>
   {planRows.map(key=>{
    const slot=plan.slots.find(s=>s.key===key),session=event.sessions.find(s=>s.session_key===key);
    const count=session?.rows.filter(bearPresent).length??0;
    const label=slot?.schedule_status==="cancelled"?(session?t("Cancelled · recorded session conflict"):t("Cancelled")):plan.missing_forecasts.includes(key)?t("Missing forecast"):slot&&(!slot.linked||slot.confidence!=="confirmed")?t("Confirm / link in Calendar"):!session?t("Not recorded"):count?t("{count} recorded participants",{count}):t("No participant evidence");
    return <div key={key} className="bear-plan-row"><div><strong>{displayTrap(trapLabel(key))}{slot||session?" · "+(slot?.tag??homeName(session?.host_alliance_id??"")):""}</strong><small>{(slot?.starts_at??session?.started_at??"").slice(0,16).replace("T"," ")}{slot||session?" UTC":""}</small></div><span className={count&&(!slot||slot.linked&&slot.schedule_status==="scheduled"&&slot.confidence==="confirmed")?"legion-ready":"legion-pending"}>{label}</span></div>;
   })}
  </div>
  <p>{t("{recorded} recorded sessions · {expected} expected",{recorded:event.sessions.length,expected:expected?.length??"?"})} · {t(plan.slots.length?"Calendar grouping":"Historical / unscheduled cycle")}</p>
  <p>{t(modeChoice==="auto"?(mode==="complete"?"All planned traps have results. Confirm all lists are complete before marking absences.":"Waiting for all planned lists. Missing results are not absences."):"Manual publication mode")}</p>
  <details open={modeChoice!=="auto"?true:undefined}><summary>{t("Advanced settings")}</summary>  <fieldset disabled={disabled}>
   <legend>{t("Publication")}</legend>
   <label><input type="radio" name="bear-publication" checked={mode==="partial"} onChange={()=>setMode("partial")}/> {t("Publish recorded attendance")}</label>
   <p>{previouslyComplete&&mode==="partial"?t("This removes the previous complete-cycle claim. "):""}{t("Unknown homes stay excluded. Missing attendance remains unknown, even when some trap results are available.")}</p>
   <label><input type="radio" name="bear-publication" checked={mode==="complete"} onChange={()=>setMode("complete")}/> {t("Finalize complete cycle")}</label>
   <p>{t("Only complete publication can mark absent players.")}</p>
   {modeChoice!=="auto"&&<button type="button" className="button button--quiet" onClick={()=>setMode("auto")}>{t("Use automatic publication mode")}</button>}
  </fieldset></details>
  {mode==="complete"&&!plan.slots.length&&<details><summary>{t("Adjust historical expected traps")}</summary><label><input type="checkbox" checked={adjustExpected} disabled={disabled} onChange={e=>setAdjustExpected(e.target.checked)}/> {t("Explicitly review the expected trap numbers")}</label>{adjustExpected&&<label>{t("Expected trap numbers")}<input value={expectedInput} disabled={disabled} onChange={e=>setExpectedInput(e.target.value)} placeholder="1, 2, 3"/></label>}<p>{t("Both original traps are required unless cancelled explicitly in Calendar. Include all recorded and expected traps.")}</p></details>}
  <div className="ocr-review-counts" role="status" aria-label={t("Bear cycle reconciliation")}>
   <span>{t("Recorded across all traps: {count} players",{count:summary.present.size})}</span>
   <span>{t("Primary activity: {count} players",{count:summary.managed.length})}</span>
   <span>{t("Outside primary activity: {count} players",{count:summary.excluded.length})}</span>
   {!!summary.unresolved.length&&<span>{t("Membership uncertain: {count} matched players",{count:summary.unresolved.length})}</span>}
  </div>
  <div className="bear-cycle-summary" role="status">
   {[[mode==="complete"?summary.absent.length:summary.eligible.filter(f=>!summary.present.has(f)).length,mode==="complete"?"Would be absent":"Known roster without attendance (unknown)"],[mode==="complete"?summary.exceptions.length:0,"Excused"],[mode==="complete"?summary.ineligible.length:0,"No duty"]].map(([value,label])=><div className="bear-cycle-stat" key={label}><strong>{value}</strong><small>{translateLabel(String(label))}</small></div>)}
  </div>
  {needsReview.length>0&&<details className="manual-review bear-home-review"><summary>{t("Review uncertain historical homes (optional)")}</summary>
   <h4>{t("Historical home review ({count})",{count:needsReview.length})}</h4>
   <p>{t("Only review players who may belong to the primary roster on {date}. Other attendees can stay as trap evidence without counting toward primary activity.",{date:occurredOn})}</p>
   {assignable.length>0&&<div className="bear-home-actions">
    <label><input type="checkbox" checked={assignable.length>0&&assignable.every(f=>selected.includes(f))} disabled={disabled} onChange={e=>setSelected(e.target.checked?assignable:[])}/> {t("Select all reviewable players")}</label>
    <label>{t("Verified home alliance")}<select aria-label={t("Verified home alliance")} value={target} disabled={disabled} onChange={e=>setTarget(e.target.value)}><option value="">{t("Unknown / clear")}</option>{alliances.map(a=><option key={a.id} value={a.id}>{a.tag} · {a.name}{a.status==="archived"?t(" (archived)"):""}</option>)}</select></label>
    <button type="button" className="button button--secondary" disabled={disabled||!selectedValid.length} onClick={()=>setHome(selectedValid,target)}>{t("Assign selected ({count})",{count:selectedValid.length})}</button>
   </div>}
   <div className="table-wrap"><table><thead><tr><th>{t("Select")}</th><th>{t("Player")}</th><th>{t("Recorded attendance")}</th><th>{t("Event-date home")}</th></tr></thead><tbody>
    {needsReview.map(f=><tr key={f}><td><input type="checkbox" aria-label={t("Select {player} for home review",{player:name(f)})} checked={selected.includes(f)} disabled={disabled||conflicts.has(f)} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,f])]:old.filter(x=>x!==f))}/></td><td>{name(f)}<small className="table-subline mono">{f}</small></td><td>{t(present.has(f)?"Present":"Not recorded")}</td><td>{conflicts.has(f)?t("Conflicting history"):<select aria-label={t("{player} event-date home",{player:name(f)})} value={reviewed[f]??""} disabled={disabled} onChange={e=>setHome([f],e.target.value)}><option value="">{t("Unknown")}</option>{alliances.map(a=><option value={a.id} key={a.id}>{a.tag}</option>)}</select>}</td></tr>)}
   </tbody></table></div>
  </details>}
  {mode==="complete"&&<details id="bear-roster-review"><summary>{t("Review event roster & exceptions ({count})",{count:roster.length})}</summary>
   <p>{t("Confirm the actual event-date roster, not today's roster. Remove players who were not eligible for this cycle.")}</p>
   <label>{t("Find roster player")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Nickname or FID")}/></label>
   <div className="table-wrap"><table><thead><tr><th>{t("Player")}</th><th>{t("Event roster")}</th><th>{t("Excused")}</th><th>{t("No duty")}</th></tr></thead><tbody>
    {rosterRows.map(f=><tr key={f}><td>{name(f)}<small className="table-subline">{homes[f]?homeName(homes[f]):t("Unknown home")}</small></td><td><input type="checkbox" aria-label={t("{player} in event roster",{player:name(f)})} checked={roster.includes(f)} disabled={disabled} onChange={e=>toggleRoster(f,e.target.checked)}/></td><td><input type="checkbox" aria-label={t("{player} excused",{player:name(f)})} checked={excused.includes(f)} disabled={disabled||!roster.includes(f)||present.has(f)&&!excused.includes(f)} onChange={e=>{setExcused(old=>e.target.checked?[...new Set([...old,f])]:old.filter(x=>x!==f));setNoDuty(old=>old.filter(x=>x!==f))}}/></td><td><input type="checkbox" aria-label={t("{player} no duty",{player:name(f)})} checked={noDuty.includes(f)} disabled={disabled||!roster.includes(f)||present.has(f)&&!noDuty.includes(f)} onChange={e=>{setNoDuty(old=>e.target.checked?[...new Set([...old,f])]:old.filter(x=>x!==f));setExcused(old=>old.filter(x=>x!==f))}}/></td></tr>)}
   </tbody></table></div>
   <p>{t("Would be absent: {players}",{players:ordered(summary.absent).map(name).join(", ")||t("None")})}</p>
  </details>}
  {summary.excluded.length>0&&<details><summary>{t("Non-primary recorded participants ({count})",{count:summary.excluded.length})}</summary><p>{ordered(summary.excluded).map(f=>name(f)+" · "+homeName(homes[f])).join(", ")}</p></details>}
  {rawIssues&&<p role="alert">{displayReview(rawIssues)}</p>}
  {!!changedHomes.length&&<div id="bear-changed-homes" tabIndex={-1} role="alert"><p>{t("Historical home evidence changed for {players}.",{players:changedHomes.map(name).join(", ")})}</p><button type="button" className="button button--secondary" disabled={disabled} onClick={()=>setReviewed(old=>Object.fromEntries(Object.entries(old).filter(([fid])=>!changedHomes.includes(fid))))}>{t("Clear conflicting home overrides")}</button></div>}
  {mode==="complete"&&issues.length>0&&<div className="notice notice--error" role="alert">{issues.map(issue=><p key={issue}>{displayReview(issue)}</p>)}</div>}
  {!summary.present.size&&<p>{t("Record actual participants before publication.")}</p>}
  {hasUnsavedChanges&&<p role="status">{t("Save the selected trap draft before publishing the cycle.")}</p>}
  <p>{t(mode==="complete"?"By confirming, you attest the complete actual trap attendance and the reviewed event-date roster.":"By publishing, you attest the recorded participants and any explicitly reviewed historical homes.")}</p>
  <PublicationReadiness blocker={blocker}/>
  <div className="manual-controls"><button type="button" className="button button--primary" disabled={disabled||!ready} onClick={async()=>{if(await confirmAction({title:t("Publish event?"),message:mode==="complete"?t("Confirm all planned trap lists are complete. {present} primary players attended, {absent} will be marked absent, and {excused} are excused. Outside attendees are not counted.",{present:summary.managed.length,absent:summary.absent.length,excused:summary.exceptions.length}):t("Publish the recorded results only. Missing attendance will remain unknown."),confirmLabel:t("Confirm & publish")}))publish();}}>{mode==="complete"?t("Publish event"):t("Publish recorded attendance")}</button></div>
 </section>;
}
