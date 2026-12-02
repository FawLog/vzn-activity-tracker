import {t,translateLabel} from "../lib/i18n";
import {displayElapsed} from "../lib/i18n/errors";
import { useAuth } from "../lib/auth";
import { EventIcon } from "../components/EventIcon";
import { CheckCircle2, UserPlus, Shield, Users, ClipboardCheck, FileClock, CalendarDays, ArrowRight, CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { UpcomingEvents } from "../components/UpcomingEvents";
import { AllianceAnalytics } from "../components/AllianceAnalytics";
import { PageHeader, SectionHeader } from "../components/Page";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { eventLabel, formatDate, formatTimestamp, shortElapsed, observationInterval } from "../lib/format";
import { navigate } from "../lib/router";
import type { OverviewData } from "../lib/types";

function AllianceEmblem({url,tag}:{url:string|null;tag:string}){
  const [failed,setFailed]=useState(false);
  let allowed=false;
  try {const parsed=new URL(url??"");allowed=parsed.protocol==="https:"&&parsed.hostname==="gof-formal-avatar.akamaized.net"&&!parsed.username&&!parsed.password&&(!parsed.port||parsed.port==="443")}catch{/* missing or invalid URL */}
  return <div className="alliance-emblem">{allowed&&!failed?<img src={url!} alt={t("{tag} alliance flag",{tag})} onError={()=>setFailed(true)} />:<div className="alliance-emblem-fallback" role="img" aria-label={t("{tag} alliance emblem unavailable",{tag})}><Shield size={25} aria-hidden="true"/><span>{tag}</span></div>}</div>;
}
export function OverviewPage() {
  const {canEdit,canManage}=useAuth();
  const { selectedGroup, alliances } = useGroupContext();
  const selectedAlliance = alliances.find(a=>a.group_id===selectedGroup?.id&&a.alliance_type==="primary"&&a.status==="active");
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const id=window.setInterval(()=>setNow(Date.now()),60000);return()=>window.clearInterval(id)},[]);

  useEffect(() => {
    let live=true;setData(null);setError("");
    if (selectedGroup) api.overview(selectedGroup.id).then(v=>{if(live)setData(v)}).catch((requestError) => {if(live)setError(requestError.message)});
    return ()=>{live=false};
  }, [selectedGroup, selectedAlliance]);

  if (!selectedGroup) return <div className="page overview-page"><PageHeader title={t("Operational overview")} description={t("Set up an alliance group before viewing scoped records.")} /><EmptyState title={t("No active group")} description={t("Create the first primary alliance to start the evidence record.")} action={canManage&&<button className="button button--primary" onClick={() => navigate("/onboarding")}>{t("Start setup")}</button>} /></div>;

  const drafts=data?Math.max(0,data.events-data.published_events):null;
  const alliance=data?.alliance;
  const tag=alliance?.external_tag??selectedAlliance?.tag??"—";
  const age=shortElapsed(alliance?.source_observed_at,now);
  const interval=observationInterval(alliance?.previous_source_observed_at,alliance?.source_observed_at);
  return (
    <div className="page intelligence-page overview-page">
      <PageHeader
        title={t("Operational overview")}
        description={t("Alliance intelligence, upcoming operations and verified activity.")}
      />
      <div className="overview-kpis" aria-label={t("Primary alliance record summary")}>
        <div className="overview-kpi"><div className="overview-kpi-icon tone-blue"><Users size={22} aria-hidden="true"/></div><div><small>{t("Active members")}</small><strong>{data?data.players.toLocaleString():"—"}</strong><span>{t("Current home roster")}</span></div></div>
        <div className="overview-kpi"><div className={"overview-kpi-icon "+(data?.published_events?"tone-green":"tone-neutral")}><ClipboardCheck size={22} aria-hidden="true"/></div><div><small>{t("Published events")}</small><strong>{data?data.published_events.toLocaleString():"—"}</strong><span>{t(data?data.published_events?"Verified event records":"No published data yet":"Primary alliance · all time")}</span></div></div>
        {canEdit&&<div className="overview-kpi"><div className={"overview-kpi-icon "+(drafts?"tone-amber":"tone-neutral")}><FileClock size={22} aria-hidden="true"/></div><div><small>{t("Draft events")}</small><strong>{drafts===null?"—":drafts.toLocaleString()}</strong><span>{t(drafts===null?"Primary alliance · all time":drafts?"Awaiting publication":"No unpublished records")}</span></div></div>}
      </div>
      {error&&<ErrorState message={error}/>}
      {canEdit&&<div className="overview-shortcuts" aria-label={t("Quick actions")}>
        <button className="button button--primary" disabled={!selectedAlliance} onClick={()=>navigate("/calendar")}><CalendarDays size={18}/>{t("Calendar")}<ArrowRight size={16}/></button>
        <button className="button button--secondary" onClick={()=>navigate("/admin?mode=players")}><UserPlus size={18}/>{t("Add player")}</button>
        {canManage&&<button className="button button--secondary" onClick={()=>navigate("/admin?mode=access")}><Shield size={18}/>{t("Member access")}</button>}
      </div>}

      {alliance ? <section className="data-panel alliance-intelligence"><SectionHeader title={t("Alliance intelligence")} description={t("WhiteoutStats · latest available observation")} />
        <div className="alliance-identity">
          <AllianceEmblem key={alliance.flag_url??tag} url={alliance.flag_url} tag={tag}/>
          <div><small>{t("Alliance · {tag}",{tag})}</small><strong>{alliance.external_name??selectedAlliance?.name??"—"}</strong><span>{t("State {state}",{state:alliance.state_id??"—"})}</span></div>
        </div>
        <div className="stats-grid">
          <div className="alliance-power"><small>{t("Total power")}</small><strong>{alliance.power?.toLocaleString()??"—"}</strong>{alliance.power_change!=null&&interval&&<span className={"power-delta "+(alliance.power_change>0?"delta-up":alliance.power_change<0?"delta-down":"")} title={t("Change between the two latest distinct WhiteoutStats observations")}>{alliance.power_change>0?"+":""}{alliance.power_change.toLocaleString()} <small>{t("since previous sync · {interval}",{interval:displayElapsed(interval)})}</small></span>}</div>
          <div className="alliance-members"><small title={t("Observed in-game roster; may include temporary visitors")}>{t("Members")}</small><strong>{alliance.member_count??"—"}</strong></div>
          <div className="alliance-state-rank"><small>{t("State power rank")}</small><strong>{alliance.power_rank?"#"+alliance.power_rank:"—"}</strong></div>
          <div className="alliance-leader"><small>{t("Leader")}</small><strong>{alliance.leader_name??"—"}</strong></div>
          <div className="alliance-observation"><small>{t("Last observation")}</small><strong title={formatTimestamp(alliance.source_observed_at)}>{age?t("{age} ago",{age:displayElapsed(age)}):"—"}</strong><span>{formatTimestamp(alliance.source_observed_at)}</span></div>
        </div></section> : selectedAlliance&&data ? <section className="data-panel"><EmptyState compact title={t("No alliance statistics yet")} description={t(canEdit?"Run WhiteoutStats Sync once configured; no external values are inferred.":"No external observation is available for this alliance.")}/></section> : null}


      {canEdit&&data&&data.published_events===0&&<section className="foundation-banner">
        <div className="foundation-banner__content">
          <h2>{t("The intelligence picture starts with verified records")}</h2>
          <p>{t("Add alliance players and enter scheduled event data to build a trusted, reviewable history. Missing evidence is never converted to zero.")}</p>

        </div>
      </section>}

      <div className="overview-operational-grid">
        <UpcomingEvents key={selectedGroup.id} groupId={selectedGroup.id} alliances={alliances} selectedAllianceId={selectedAlliance?.id} now={now}/>
        <section className="data-panel analytics-recent">
            <SectionHeader title={t("Recent event records")} description={t(canEdit?"Latest primary records · drafts and published":"Latest published primary records")} action={<button className="button button--quiet" onClick={() => navigate("/events")}>{t("Event history")}</button>} />
            {error ? <p className="overview-unavailable">{t("Recent records unavailable.")}</p> : !data ? <LoadingState /> : data.recent_events.length === 0 ? (
              <EmptyState compact title={t("No events yet")} description={t(canEdit?"Enter data from a scheduled event in Calendar. Historical records are available in Event history.":"Published results will appear here when reviewed by an officer.")} action={<button className="button button--secondary" onClick={() => navigate("/calendar")}>{t("Open calendar")}</button>} />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>{t("Event")}</th><th>{t("Date")}</th><th>{t("Status")}</th><th className="number-cell">{t("Participants")}</th></tr></thead>
                  <tbody>{data.recent_events.map((event) => (
                    <tr key={event.id} className="clickable-row">
                      <td><button className="table-link event-name" onClick={() => navigate(`/events/${event.id}`)}><EventIcon eventType={event.event_type}/><span>{eventLabel(event.event_type)}</span></button></td><td>{formatDate(event.occurred_on)}</td><td><span className={`status status--${event.status}`}>{event.status==="published"?<CheckCircle2 size={13} aria-hidden="true"/>:<CircleAlert size={13} aria-hidden="true"/>}{translateLabel(event.status)}</span></td><td className="number-cell">{event.participant_count ?? "—"}{event.registered_count!=null&&event.participant_count!=null?` / ${event.registered_count}`:""}<small className="table-subline">{event.registered_count!=null?t("Attended / Registered"):translateLabel(event.participant_label??"")}{event.participant_complete===false&&event.participant_count!=null&&<> · <span className="event-partial">{t("Partial")}</span></>}</small></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
        </section>
      </div>
      <AllianceAnalytics key={selectedGroup.id} groupId={selectedGroup.id}/>
    </div>
  );
}
