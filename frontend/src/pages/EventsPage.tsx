import { useAuth } from "../lib/auth";
import { CalendarRange, FilePlus, Files, CheckCircle2, FilePenLine, Info } from "lucide-react";
import { EventIcon } from "../components/EventIcon";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { PageHeader, SectionHeader } from "../components/Page";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { eventLabel, formatDate, eventTypeOptions } from "../lib/format";
import { navigate } from "../lib/router";
import type { EventRecord } from "../lib/types";

export function EventsPage() {
  const {canEdit}=useAuth();
  const { selectedGroup, alliances } = useGroupContext();
  const selectedAlliance=alliances.find(a=>a.group_id===selectedGroup?.id&&a.alliance_type==="primary");
  const groupId=selectedGroup?.id,allianceId=selectedAlliance?.id;
  const [sortValue,setSortValue]=useState("occurred_on:desc");
  const [status,setStatus]=useState("all");
  const [type,setType]=useState("all");
  const [query,setQuery]=useState("");
  const [retry,setRetry]=useState(0);
  const key=groupId+"|"+allianceId+"|"+sortValue+"|"+retry;
  const [loaded,setLoaded]=useState<{key:string;items:EventRecord[]}|null>(null);
  const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
  useEffect(()=>{
    if(!groupId||!allianceId)return;
    let live=true;
    const [sort,direction]=sortValue.split(":");
    api.events(groupId,allianceId,sort,direction).then(r=>{if(live)setLoaded({key,items:r.items});}).catch(e=>{if(live)setFailure({key,message:e instanceof Error?e.message:"Unable to load history"});});
    return()=>{live=false};
  },[groupId,allianceId,sortValue,key]);
  if(!selectedGroup||!selectedAlliance)return <div className="page events-page"><EmptyState title="No active alliance" description="Configure the primary alliance before viewing event history."/></div>;
  const events=loaded?.key===key?loaded.items:null;
  const error=failure?.key===key?failure.message:"";
  const writable=canEdit&&selectedGroup.status==="active"&&selectedAlliance.status==="active";
  const visible=(events??[]).filter(r=>(status==="all"||r.status===status)&&(type==="all"||r.event_type===type)&&(!query.trim()||[eventLabel(r.event_type),r.occurred_on,r.id,r.alliance_name??""].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="page events-page"><PageHeader title="Event history" description={selectedAlliance.name+(canEdit?" · Actual records, historical imports and corrections":" · Published results")} action={<button className="button button--primary" onClick={()=>navigate("/calendar")}><CalendarRange size={17}/>Open calendar</button>}/>
    {canEdit&&<section className="data-panel event-history-guidance"><Info size={20} aria-hidden="true"/><div><h2>Historical records</h2><p>Use Calendar to enter registration and results for scheduled events. Import here only when no suitable schedule exists. Existing drafts and published records remain available for review.</p></div>{writable&&<button className="button button--secondary" onClick={()=>navigate("/admin?mode=events")}><FilePlus size={16}/>Import historical event</button>}</section>}
    {events&&<section className="event-history-summary" aria-label="Loaded record summary"><div className="event-history-stat"><span className="event-history-stat-icon tone-blue"><Files size={21} aria-hidden="true"/></span><div><small>Loaded records</small><strong>{events.length.toLocaleString()}</strong><span>Primary alliance</span></div></div><div className="event-history-stat"><span className="event-history-stat-icon tone-green"><CheckCircle2 size={21} aria-hidden="true"/></span><div><small>Published</small><strong>{events.filter(r=>r.status==="published").length.toLocaleString()}</strong><span>Reviewed records</span></div></div>{canEdit&&<div className="event-history-stat"><span className="event-history-stat-icon tone-amber"><FilePenLine size={21} aria-hidden="true"/></span><div><small>Drafts</small><strong>{events.filter(r=>r.status==="draft").length.toLocaleString()}</strong><span>Not published</span></div></div>}</section>}
    <div className="toolbar calendar-toolbar event-history-filters" role="group" aria-label="Event history filters"><label className="select-control">Find record<input aria-label="Find record" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Event, UTC date or ID"/></label><label className="select-control">Record status<select aria-label="Record status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{canEdit&&<option value="draft">Draft</option>}<option value="published">Published</option></select></label><label className="select-control">Event type<select aria-label="Event type" value={type} onChange={e=>setType(e.target.value)}><option value="all">All types</option>{eventTypeOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label className="select-control">Sort<select aria-label="Sort" value={sortValue} onChange={e=>setSortValue(e.target.value)}><option value="occurred_on:desc">Newest event date</option><option value="occurred_on:asc">Oldest event date</option><option value="event_type:asc">Event type</option><option value="status:asc">Status</option></select></label></div>
    {error?<ErrorState message={error} action={<button className="button button--quiet" onClick={()=>setRetry(n=>n+1)}>Retry</button>}/>:!events?<LoadingState label="Loading event history"/>:!visible.length?<EmptyState title={events.length?"No matching records":"No event records yet"} description={events.length?"Change the filters to find other records.":canEdit?"Enter data through Calendar, or import a historical record if no schedule exists.":"No published results yet."} action={<button className="button button--secondary" onClick={()=>events.length?(setStatus("all"),setType("all"),setQuery("")):navigate("/calendar")}>{events.length?"Clear filters":"Open calendar"}</button>}/>:<section className="data-panel data-panel--page event-history-list" aria-label="Event records"><SectionHeader title="Event records" description={`${visible.length.toLocaleString()} of ${events.length.toLocaleString()} loaded records`}/><div className="table-wrap event-history-table" role="region" aria-label="Scrollable event records" tabIndex={0}><table><thead><tr><th>Event</th><th>Date</th><th>Status</th><th className="number-cell">Participants</th><th/></tr></thead><tbody>{visible.map(record=><tr key={record.id} className="clickable-row"><td><button className="table-link event-name" onClick={()=>navigate("/events/"+encodeURIComponent(record.id))}><EventIcon eventType={record.event_type}/><span>{eventLabel(record.event_type)}</span></button></td><td>{formatDate(record.occurred_on)}</td><td><span className={`status status--${record.status}`}>{record.status}</span></td><td className="number-cell">{record.participant_count??"—"}{record.registered_count!=null&&record.participant_count!=null?` / ${record.registered_count}`:""}<small className="table-subline">{record.registered_count!=null?"Attended / Registered":record.participant_label??""}{record.participant_complete===false&&record.participant_count!=null&&<> · <span className="event-partial">Partial</span></>}</small></td><td className="row-arrow" aria-hidden="true">→</td></tr>)}</tbody></table></div></section>}
  </div>;
}
