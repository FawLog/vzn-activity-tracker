import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import { EventIcon } from "../components/EventIcon";
import { FileClock, LockKeyhole, Plus, UserPlus, Archive, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState, Notice } from "../components/Feedback";
import { PageHeader, SectionHeader } from "../components/Page";
import { navigate } from "../lib/router";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { eventTypeOptions, eventLabel, formatTimestamp } from "../lib/format";
import { MemberAccessPanel } from "../components/MemberAccessPanel";
import { OfficerAccountsPanel } from "../components/OfficerAccountsPanel";
import {useAuth} from "../lib/auth";
import type { AuditRecord } from "../lib/types";

type Mode = "players" | "events" | "access" | "accounts";

export function AdminPage() {
  const { selectedGroup, alliances } = useGroupContext();
  const {canManage}=useAuth();
  const selectedAlliance=alliances.find(a=>a.group_id===selectedGroup?.id&&a.alliance_type==="primary"&&a.status==="active");
  const queryMode = new URLSearchParams(window.location.search).get("mode");
  const [mode, setMode] = useState<Mode>(queryMode === "events" ? "events" : canManage&&queryMode==="access"?"access":canManage&&queryMode==="accounts"?"accounts":"players");
  const [audit, setAudit] = useState<AuditRecord[] | null>(null);
  const [auditError, setAuditError] = useState("");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [eventType,setEventType]=useState("");

  const refreshAudit = useCallback(() => {
    if(canManage)api.audit().then((result) => setAudit(result.items)).catch((requestError) => setAuditError(requestError.message));
  }, [canManage]);
  useEffect(refreshAudit, [refreshAudit]);

  const createPlayer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSubmitting(true); setMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!selectedGroup) return;
    try { await api.createPlayer(selectedGroup.id, { fid: String(form.get("fid") ?? ""), nickname: String(form.get("nickname") ?? "") }); formElement.reset(); setMessage({ tone: "success", text: "Player record created in the selected group." }); refreshAudit(); }
    catch (requestError) { setMessage({ tone: "error", text: requestError instanceof Error ? requestError.message : "Unable to create player." }); }
    finally { setSubmitting(false); }
  };

  const createEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSubmitting(true); setMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!selectedGroup || !selectedAlliance) return;
    try { await api.createEvent(selectedGroup.id, selectedAlliance.id, { event_type: String(form.get("event_type") ?? ""), occurred_on: String(form.get("occurred_on") ?? ""), status: String(form.get("status") ?? "draft") }); formElement.reset(); setEventType(""); setMessage({ tone: "success", text: "Event record created for the primary alliance." }); refreshAudit(); }
    catch (requestError) { setMessage({ tone: "error", text: requestError instanceof Error ? requestError.message : "Unable to create event." }); }
    finally { setSubmitting(false); }
  };

  if ((!selectedGroup || !selectedAlliance) && !canManage) return <div className="page admin-page"><PageHeader title={t("Administration")} description={t("Select a group with an active primary alliance before creating records.")} /></div>;
  return <div className="page admin-page"><PageHeader title={t("Administration")} description={selectedGroup&&selectedAlliance?t("Create records in {group} / {alliance}.",{group:selectedGroup.name,alliance:selectedAlliance.name}):t("Select an active group to create records; account management remains available.")} /><div className="privacy-note"><LockKeyhole size={18} />{canManage?t("Owner access: manage records, credentials and audit history."):t("Officer access: edit records in your assigned group. Account management is owner-only.")}</div><div className={"admin-tabs"+(canManage?" admin-tabs--owner":"")} role="tablist" aria-label={t("Administration sections")}><button className={mode === "players" ? "active" : ""} onClick={() => setMode("players")} role="tab" aria-selected={mode === "players"}><UserPlus size={18} aria-hidden="true"/>{t("Players")}</button><button className={mode === "events" ? "active" : ""} onClick={() => setMode("events")} role="tab" aria-selected={mode === "events"}><Archive size={18} aria-hidden="true"/>{t("Historical imports")}</button>{canManage&&<><button className={mode==="access"?"active":""} onClick={()=>setMode("access")} role="tab" aria-selected={mode==="access"}><ShieldCheck size={18} aria-hidden="true"/>{t("Member access")}</button><button className={mode==="accounts"?"active":""} onClick={()=>setMode("accounts")} role="tab" aria-selected={mode==="accounts"}><ShieldCheck size={18} aria-hidden="true"/>{t("Officer accounts")}</button></>}</div><div className={"admin-layout"+(canManage?"":" admin-layout--officer")}><section className="editor-panel admin-editor" aria-label={t("Administration form")}>{canManage&&mode==="accounts"?<OfficerAccountsPanel onChanged={refreshAudit}/>:canManage&&mode==="access"?<MemberAccessPanel onChanged={refreshAudit}/>:!selectedGroup||!selectedAlliance?<EmptyState compact title={t("No active primary alliance")} description={t("Select an active group before creating records.")}/>:mode === "players" ? <><SectionHeader title={t("Create player")} description={t("Player ID is global. This creates an unconfirmed technical profile; it appears in the managed roster after primary membership is confirmed by synchronization.")} /><form className="record-form" onSubmit={createPlayer}><label>ID <span>*</span><input name="fid" maxLength={32} required autoComplete="off" /><small>{t("Primary game identifier")}</small></label><label>{t("Nickname")} <span>*</span><input name="nickname" maxLength={80} required autoComplete="off" /><small>{t("Current display name")}</small></label>{message && <Notice tone={message.tone}>{displayError(message.text)}</Notice>}<button className="button button--primary" type="submit" disabled={submitting}><UserPlus size={17} />{submitting ? t("Saving…") : t("Add player")}</button></form></> : <><SectionHeader title={t("Import historical event")} description={t("Use only when no suitable calendar schedule exists. Record owner: {alliance}.",{alliance:selectedAlliance.name})} /><form className="record-form" onSubmit={createEvent}><label>{t("Event type")} <span>*</span><span className="game-select"><EventIcon eventType={eventType}/><select name="event_type" required value={eventType} onChange={e=>setEventType(e.target.value)}><option value="" disabled>{t("Select event type")}</option>{eventTypeOptions.map(([value]) => <option value={value} key={value}>{eventLabel(value)}</option>)}</select></span></label><label>{t("Event date")} <span>*</span><input name="occurred_on" type="date" required /></label><p className="admin-form-note">{t("New records are drafts. For scheduled events, enter data directly from Calendar. Review historical records in Event history.")}</p><div className="button-row"><button type="button" className="button button--quiet" onClick={()=>navigate("/calendar")}>{t("Open calendar")}</button><button type="button" className="button button--quiet" onClick={()=>navigate("/events")}>{t("Event history")}</button></div>{message && <Notice tone={message.tone}>{displayError(message.text)}</Notice>}<button className="button button--primary" type="submit" disabled={submitting}><Plus size={17} />{submitting ? t("Saving…") : t("Import historical event")}</button></form></>}</section>{canManage&&<section className="audit-panel" aria-label={t("Audit history")}><SectionHeader title={t("Activity / Audit")} description={t("Attributed record and account changes; shared owner actions are labeled admin.")} action={<FileClock size={20} />} />{auditError ? <ErrorState message={auditError} /> : !audit ? <LoadingState label={t("Loading audit history")} /> : audit.length === 0 ? <EmptyState compact title={t("No changes recorded")} description={t("Create a player or event to see attributed activity here.")} /> : <div className="table-wrap admin-audit-table" role="region" aria-label={t("Scrollable audit history")} tabIndex={0}><table><thead><tr><th>{t("Action")}</th><th>{t("Record")}</th><th>{t("Author")}</th><th>{t("Time")}</th></tr></thead><tbody>{audit.map((item) => <tr key={item.id}><td>{item.action}</td><td><strong>{item.entity_type}</strong><small className="table-subline mono">{item.entity_id.slice(0, 14)}</small></td><td>{item.actor}</td><td>{formatTimestamp(item.created_at)}</td></tr>)}</tbody></table></div>}</section>}</div></div>;
}
