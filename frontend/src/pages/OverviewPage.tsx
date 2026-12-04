import {t} from "../lib/i18n";
import {displayElapsed} from "../lib/i18n/errors";
import { useAuth } from "../lib/auth";
import { EventRecordsTable } from "../components/EventRecordsTable";
import { Shield, Users, FileClock } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { UpcomingEvents } from "../components/UpcomingEvents";
import { AllianceAnalytics } from "../components/AllianceAnalytics";
import { PageHeader, SectionHeader } from "../components/Page";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { shortElapsed, observationInterval } from "../lib/format";
import { navigate } from "../lib/router";
import type { OverviewData } from "../lib/types";
import "../overview-summary.css";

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
  const groupId=selectedGroup?.id;
  const allianceId=selectedAlliance?.id;
  const key=JSON.stringify([groupId,allianceId]);
  const [loaded,setLoaded]=useState<{key:string;data:OverviewData}|null>(null);
  const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
  const data=loaded?.key===key?loaded.data:null;
  const error=failure?.key===key?failure.message:"";
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const id=window.setInterval(()=>setNow(Date.now()),60000);return()=>window.clearInterval(id)},[]);

  useEffect(() => {
    let live=true;setLoaded(null);setFailure(null);
    if(groupId)api.overview(groupId).then(data=>{if(live)setLoaded({key,data})}).catch(requestError=>{if(live)setFailure({key,message:requestError.message})});
    return ()=>{live=false};
  }, [groupId,key]);

  if (!selectedGroup) return <div className="page overview-page"><PageHeader title={t("Operational overview")} description={t("Set up an alliance group before viewing scoped records.")} /><EmptyState title={t("No active group")} description={t("Create the first primary alliance to start the evidence record.")} action={canManage&&<button className="button button--primary" onClick={() => navigate("/onboarding")}>{t("Start setup")}</button>} /></div>;

  const drafts=data?Math.max(0,data.events-data.published_events):0;
  const recent=data?.recent_published_events??data?.recent_events.filter(event=>event.status==="published")??[];
  const alliance=data?.alliance;
  const tag=alliance?.external_tag??selectedAlliance?.tag??"—";
  const name=alliance?.external_name??selectedAlliance?.name??selectedGroup.name;
  const state=alliance?.state_id??selectedAlliance?.state_id;
  const age=shortElapsed(alliance?.source_observed_at,now);
  const interval=observationInterval(alliance?.previous_source_observed_at,alliance?.source_observed_at);
  return (
    <div className="page intelligence-page overview-page">
      <PageHeader title={t("Operational overview")} description={t("Recent results and upcoming events.")}/>
      <section className="data-panel overview-alliance" aria-label={t("Primary alliance record summary")}>
        <div className="overview-alliance-heading">
          <div className="alliance-identity">
            <AllianceEmblem key={alliance?.flag_url??tag} url={alliance?.flag_url??null} tag={tag}/>
            <div><small>{t("Alliance · {tag}",{tag})}</small><strong>{name}</strong>{state&&<span>{t("State {state}",{state})}</span>}</div>
          </div>
          <div className="overview-roster">
            <Users size={20} aria-hidden="true"/>
            <div><strong>{data?data.players.toLocaleString():"—"}</strong><span>{t("Current home roster")}</span></div>
          </div>
        </div>
        {alliance&&<details className="overview-alliance-details">
          <summary>{t("About the alliance")}</summary>
          <dl>
            <div><dt>{t("Total power")}</dt><dd>{alliance.power?.toLocaleString()??"—"}</dd></div>
            <div><dt>{t("State power rank")}</dt><dd>{alliance.power_rank?"#"+alliance.power_rank:"—"}</dd></div>
            <div><dt>{t("Leader")}</dt><dd>{alliance.leader_name??"—"}</dd></div>
          </dl>
          {canEdit&&age&&<p>{t("Last observation")}: {t("{age} ago",{age:displayElapsed(age)})}{alliance.power_change!=null&&interval&&<> · {alliance.power_change>0?"+":""}{alliance.power_change.toLocaleString()} {t("since previous sync · {interval}",{interval:displayElapsed(interval)})}</>}</p>}
        </details>}
      </section>
      {error&&<ErrorState message={error}/>}
      {canEdit&&drafts>0&&<section className="data-panel overview-publication-inbox" aria-label={t("Awaiting publication")}>
        <FileClock size={21} aria-hidden="true"/>
        <div><h2>{t("Awaiting publication")}</h2><p>{t("Drafts to review: {count}",{count:drafts.toLocaleString()})}</p></div>
        <button className="button button--secondary" type="button" onClick={()=>navigate("/events?status=draft")}>{t("Review drafts")}</button>
      </section>}
      <AllianceAnalytics key={selectedGroup.id} groupId={selectedGroup.id} canReview={canEdit}/>
      <div className="overview-operational-grid">
        <UpcomingEvents key={selectedGroup.id} groupId={selectedGroup.id} alliances={alliances} selectedAllianceId={selectedAlliance?.id} now={now}/>
        <section className="data-panel analytics-recent" aria-label={t("Recent event records")}>
          <SectionHeader title={t("Recent event records")} description={t("Latest published primary records")} action={<button className="button button--quiet" onClick={() => navigate("/events")}>{t("Event history")}</button>} />
          {error ? <p className="overview-unavailable">{t("Recent records unavailable.")}</p> : !data ? <LoadingState /> : recent.length === 0 ? (
            <EmptyState compact title={t("No published data yet")} description={t(canEdit?"Enter data from a scheduled event in Calendar. Historical records are available in Event history.":"Published results will appear here when reviewed by an officer.")} action={<button className="button button--secondary" onClick={() => navigate("/calendar")}>{t("Open calendar")}</button>} />
          ) : <EventRecordsTable records={recent} variant="recent"/>}
        </section>
      </div>
    </div>
  );
}
