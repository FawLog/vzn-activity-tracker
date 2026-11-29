import { useNavigationGuard } from "../lib/navigation-guard";
import {useRef,useState} from "react";
import type {Alliance,ManualEvent,Player} from "../lib/types";
import {foundryRegistrationPreview,legionEvidenceStatus} from "../lib/foundryRegistration";
type Completion={revisions:Record<string,number>;roster:string[];home_alliances?:Record<string,string>;excused:string[];no_duty:string[];expected_sessions:number;confirm_legion_evidence?:boolean};
export function AttendanceFinalReview({event,candidates,alliances,allianceId,occurredOn,disabled,hasUnsavedChanges,publicationError,onEditLegion,onPublish}:{event:ManualEvent;candidates:Player[];alliances:Alliance[];allianceId:string;occurredOn:string;disabled:boolean;hasUnsavedChanges?:boolean;publicationError?:string;onEditLegion?:(id:string,stage:"registration"|"results")=>void;onPublish:(value:Completion)=>void}){
 const bear=event.event_type==="bear_trap";
 const foundry=event.event_type==="foundry";
 const canyon=event.event_type==="canyon";
 const legionBattle=foundry||canyon;
 const isPresent=(r:ManualEvent["sessions"][number]["rows"][number])=>legionBattle?(r.metrics.personal_points??0)>0:r.attendance==="confirmed_present"||(r.metrics.damage??0)>0||(r.metrics.personal_points??0)>0;
 const present=new Set(event.sessions.flatMap(s=>s.rows.filter(isPresent).map(r=>r.fid)));
 const prior=event.completion??[];
 const historical=event.historical_homes??{};
 const priorHomes=Object.fromEntries(prior.filter(r=>r.home_alliance_id).map(r=>[r.fid,r.home_alliance_id!]));
 const suggested=candidates.filter(p=>historical[p.fid]===allianceId||!historical[p.fid]&&p.group_status==="active"&&p.primary_alliance_id===allianceId).map(p=>p.fid);
 const allowed=(fid:string)=>!historical[fid]||historical[fid]===allianceId;
 const priorRoster=prior.filter(r=>r.roster_member&&allowed(r.fid)&&(!bear||!r.home_alliance_id||r.home_alliance_id===allianceId)).map(r=>r.fid);
 const initialRoster=bear?[...new Set([...priorRoster,...suggested])]:prior.length?priorRoster:suggested;
 const [homes,setHomes]=useState<Record<string,string>>(()=>({...priorHomes,...historical}));
 const [roster,setRoster]=useState<string[]>(()=>legionBattle?[...new Set([...initialRoster,...event.sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered"&&allowed(r.fid)).map(r=>r.fid))])]:initialRoster);
 const managedPresent=[...present].filter(f=>!bear||homes[f]===allianceId);
 const excludedPresent=[...present].filter(f=>bear&&!!homes[f]&&homes[f]!==allianceId);
 const uncertainPresent=[...present].filter(f=>bear&&!homes[f]);
 const [excused,setExcused]=useState<string[]>(prior.filter(r=>r.outcome==="excused").map(r=>r.fid));
 const [noDuty,setNoDuty]=useState<string[]>(prior.filter(r=>r.outcome==="no_duty").map(r=>r.fid));
 const [query,setQuery]=useState("");
 const [expected,setExpected]=useState(bear?String(prior.length?event.sessions.length:3):"2");
 const [confirmed,setConfirmed]=useState(false);

 const fingerprint=JSON.stringify({homes,roster,excused,noDuty,expected,confirmed});
 const initial=useRef(fingerprint);
 useNavigationGuard(initial.current!==fingerprint,false);
 const eligible=new Set(roster);
 const exceptions=excused.filter(f=>eligible.has(f)&&!present.has(f));
 const ineligible=noDuty.filter(f=>eligible.has(f)&&!present.has(f));
 const absent=roster.filter(f=>!present.has(f)&&!exceptions.includes(f)&&!ineligible.includes(f));
 const registration=legionBattle?foundryRegistrationPreview(event.sessions,roster,[...exceptions,...ineligible]):null;
 const legions=["legion_1","legion_2"].map((key,i)=>{const session=event.sessions.find(s=>s.session_key===key);return {key,label:"Legion "+(i+1),session,...legionEvidenceStatus(session)}});
 const evidenceReady=event.sessions.length===2&&legions.every(l=>l.ready);
 const selectedFids=new Set(event.sessions.flatMap(s=>s.rows.filter(r=>r.registration==="registered").map(r=>r.fid)));
 const missingSelected=legionBattle?[...selectedFids].filter(fid=>!eligible.has(fid)&&!present.has(fid)):[];
 const valid=Number.isInteger(Number(expected))&&Number(expected)>0&&Number(expected)<=30&&event.sessions.length===Number(expected)&&event.sessions.every(s=>s.rows.length>0)&&roster.length>0&&(!bear||roster.every(f=>homes[f]===allianceId))&&(!legionBattle||evidenceReady&&!missingSelected.length);
 const toggle=(f:string,values:string[],set:(v:string[])=>void)=>{set(values.includes(f)?values.filter(x=>x!==f):[...values,f]);setConfirmed(false)};
 const rosterControls=<>
  <label>Find roster exceptions<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nickname or FID"/></label>
  {query.trim()&&<div className="table-wrap"><table><thead><tr><th>Player</th><th>Event roster</th><th>Excused</th><th>No duty</th></tr></thead><tbody>{candidates.filter(p=>allowed(p.fid)&&(!bear||!homes[p.fid]||homes[p.fid]===allianceId)&&((p.nickname??"")+" "+p.fid).toLowerCase().includes(query.toLowerCase())).slice(0,30).map(p=><tr key={p.fid}><td>{p.nickname??p.fid}</td><td><input type="checkbox" aria-label={p.fid+" in event roster"} checked={eligible.has(p.fid)} disabled={disabled} onChange={e=>{setRoster(v=>e.target.checked?[...new Set([...v,p.fid])]:v.filter(f=>f!==p.fid));setConfirmed(false)}}/></td><td><input type="checkbox" aria-label={p.fid+" excused"} checked={exceptions.includes(p.fid)} disabled={disabled||!eligible.has(p.fid)||present.has(p.fid)} onChange={()=>{toggle(p.fid,excused,setExcused);setNoDuty(v=>v.filter(f=>f!==p.fid))}}/></td><td><input type="checkbox" aria-label={p.fid+" no duty"} checked={ineligible.includes(p.fid)} disabled={disabled||!eligible.has(p.fid)||present.has(p.fid)} onChange={()=>{toggle(p.fid,noDuty,setNoDuty);setExcused(v=>v.filter(f=>f!==p.fid))}}/></td></tr>)}</tbody></table></div>}
  <details><summary>Review event roster ({roster.length})</summary><p>{roster.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")}</p></details>
  {(!legionBattle||evidenceReady)&&<details><summary>Would be absent ({absent.length})</summary><p>{absent.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")}</p></details>}
  <p>Excused: {exceptions.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")||"None"} · No duty: {ineligible.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")||"None"}</p>
 </>;
 return <div className="manual-review">
  <h3>{legionBattle?"Review & publish":"Final attendance review"}</h3>
  <p>{legionBattle?"Check both legions and the event-date roster, then publish once.":"One event, one attendance outcome. Confirm the complete event-date roster and all actual participants."} Roster date: {occurredOn}.</p>
  {!legionBattle&&<div className="manual-controls"><label>Expected {bear?"traps":"legions"}<input type="number" min={1} max={30} value={expected} disabled={disabled||!bear} onChange={e=>{setExpected(e.target.value);setConfirmed(false)}}/></label><span>{event.sessions.length} recorded</span><span>{new Set([...roster,...managedPresent]).size} reviewed · {managedPresent.length} primary present · {exceptions.length} excused · {ineligible.length} no duty · {(legionBattle&&event.sessions.length!==2)||(legionBattle&&!event.sessions.every(s=>s.registration_complete&&s.results_complete))?"Attendance pending":absent.length+" absent if confirmed"}</span></div>}
  {legionBattle&&<>
    <div className="legion-evidence-list" role="group" aria-label="Legion evidence">{legions.map(l=><div className="legion-evidence-row" key={l.key}>
      <div className="legion-evidence-title"><strong>{l.label}</strong><small>{l.present} present</small></div>
      <div><small>Registration</small><span>{l.registration}</span></div>
      <div><small>Personal ranking</small><span>{l.ranking}</span></div>
      <div className="legion-evidence-action"><span className={l.ready?"legion-ready":"legion-pending"}>{l.ready?"Ready":"Needs review"}</span>{l.session&&onEditLegion&&<button type="button" className="button button--quiet" disabled={disabled} onClick={()=>onEditLegion(l.session!.id,l.stage)}>{l.ready?"Review":"Fix"}</button>}</div>
    </div>)}</div>
    <p role="status"><strong>{present.size} present</strong> · {roster.length} roster · {exceptions.length} excused · {ineligible.length} no duty{evidenceReady?" · "+absent.length+" absent if confirmed":""}</p>
    {registration&&<details><summary>Registration breakdown · {registration.registered.length} selected{registration.complete?" · "+registration.notRegistered.length+" not registered":" · "+registration.unknown.length+" unknown"}</summary><p>{registration.complete?"Both lists verified. Unlisted eligible players are not registered.":"Unlisted players remain unknown until both lists are verified at publication."}</p>{registration.complete&&<p>{registration.notRegistered.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")||"None"}</p>}</details>}
    {evidenceReady?<p className="legion-ready" role="status">Both legions are ready for final confirmation.</p>:<p className="manual-help" role="status">Resolve the issues shown above before publishing. Both legions need saved registration counts and personal rankings.</p>}
    {missingSelected.length>0&&<p role="alert">Include selected non-attending players in the event roster: {missingSelected.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")}</p>}
    {hasUnsavedChanges&&<p role="status">Save the current draft before publishing.</p>}
    {roster.length===0&&<p role="alert">Review the event roster before publishing.</p>}
  </>}
  {!legionBattle&&<p>{event.sessions.map(s=>s.session_key.replaceAll("_"," ")+": "+s.rows.filter(isPresent).length+" present").join(" · ")}</p>}
  {bear&&<><div className="manual-controls"><p>Review the primary alliance roster on the cycle date. Attendance at any host counts once. Historical homes are locked; unresolved players are not counted as primary attendees or absences.</p><span>{roster.filter(f=>homes[f]===allianceId).length} confirmed primary roster</span><span>{roster.filter(f=>!homes[f]).length} unconfirmed roster</span><span>{uncertainPresent.length} attendees with unknown home</span></div>{excludedPresent.length>0&&<details><summary>Excluded host-only attendees ({excludedPresent.length})</summary><p>{excludedPresent.map(f=>candidates.find(p=>p.fid===f)?.nickname??f).join(", ")}. Raw trap evidence is retained.</p></details>}</>}
  {bear&&[...new Set([...roster,...present])].filter(f=>!historical[f]).map(f=><label key={f}>{candidates.find(p=>p.fid===f)?.nickname??f} · reviewed home<select aria-label={f+" reviewed home"} value={homes[f]??""} disabled={disabled} onChange={e=>{const value=e.target.value;setHomes(v=>({...v,[f]:value}));if(value&&value!==allianceId)setRoster(v=>v.filter(id=>id!==f));setConfirmed(false)}}><option value="">Confirm home</option>{alliances.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>)}
  {legionBattle?<details><summary>Roster &amp; exceptions ({roster.length})</summary>{rosterControls}</details>:rosterControls}
  {legionBattle?<p className="manual-help">By publishing, you confirm both full registration lists, both full personal rankings and the historical roster above. Registered players with zero or missing points are no-shows; other eligible non-attendees are absent. If the evidence is partial, use partial publication instead.</p>:<label><input type="checkbox" checked={confirmed} disabled={disabled||!valid} onChange={e=>setConfirmed(e.target.checked)}/>I verified the full primary event-date roster and attendance for every expected session. Mark only eligible primary members absent.</label>}
  {publicationError&&legionBattle&&<div className="notice notice--error" role="alert">{publicationError}</div>}
  <button className="button button--primary" disabled={disabled||!valid||(!legionBattle&&!confirmed)} onClick={()=>onPublish({revisions:Object.fromEntries(event.sessions.map(s=>[s.id,s.revision])),roster,...(bear?{home_alliances:Object.fromEntries([...new Set([...roster,...present])].filter(f=>!!homes[f]).map(f=>[f,homes[f]]))}:{}),excused:exceptions,no_duty:ineligible,expected_sessions:Number(expected),...(legionBattle?{confirm_legion_evidence:true}:{})})}>{legionBattle?"Confirm & publish":"Finalize and publish"}</button>
 </div>
}
