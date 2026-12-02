import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import { ArrowLeft, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { Notice } from "../components/Feedback";
import { AllianceConnection } from "../components/AllianceConnection";
import { PageHeader } from "../components/Page";
import { useGroupContext } from "../lib/group-context";
import { navigate } from "../lib/router";

export function CreateGroupPage() {
  const { refresh } = useGroupContext();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [initialSync, setInitialSync] = useState<{ status: string; message?: string | null; found_count?: number; added_count?: number; updated_count?: number } | null>(null);
  const [allianceTag, setAllianceTag] = useState("");
  const [allianceStateId, setAllianceStateId] = useState("");
  const [previewToken, setPreviewToken] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setSubmitting(true); const form = new FormData(event.currentTarget); try { const group = await api.createGroup({ name: String(form.get("name")), discord_server_id: String(form.get("discord_server_id")) || null, combined_statistics: false, primary_alliance_name: String(form.get("alliance_name")), primary_alliance_tag: String(form.get("alliance_tag")), primary_alliance_state_id: String(form.get("state_id")), assign_legacy_events: false, confirm_legacy_assignment: false, whiteoutstats_preview_token: previewToken || undefined }); await refresh({ groupId: group.id }); setInitialSync(group.initial_sync ?? null); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create group."); } finally { setSubmitting(false); } };
  if (initialSync) return <div className="page group-setup-page"><PageHeader title={t("Alliance group created")} description={t("The primary alliance is ready for scoped records.")} /><Notice tone={initialSync.status === "failed" ? "error" : "success"}>{initialSync.status === "success" ? t("Initial roster import: {found} found, {added} added, {updated} updated.",{found:initialSync.found_count ?? 0,added:initialSync.added_count ?? 0,updated:initialSync.updated_count ?? 0}) : displayError(initialSync.message ?? "Synchronization is not configured. You can start it later from Alliance groups.")}</Notice><button className="button button--primary" onClick={() => navigate("/groups")}>{t("Continue to alliance settings")}</button></div>;
  return <div className="page group-setup-page"><button className="back-link back-link--page" onClick={() => navigate("/groups")}><ArrowLeft size={17} />{t("Alliance groups")}</button><PageHeader title={t("Create alliance group")} description={t("Each new group begins with exactly one primary alliance and its own future access boundary.")} /><section className="editor-panel editor-panel--narrow"><form className="record-form" onSubmit={submit}><label>{t("Group name")} <span>*</span><input name="name" required /></label><label>{t("Primary alliance name")} <span>*</span><input name="alliance_name" required /></label><div className="form-columns"><label>{t("Tag")} <span>*</span><input name="alliance_tag" required value={allianceTag} onChange={(event) => { setAllianceTag(event.target.value); setPreviewToken(""); }} /></label><label>{t("State ID")} <span>*</span><input name="state_id" required value={allianceStateId} onChange={(event) => { setAllianceStateId(event.target.value); setPreviewToken(""); }} /></label></div><AllianceConnection tag={allianceTag} stateId={allianceStateId} confirmed={Boolean(previewToken)} onConfirmed={setPreviewToken} /><label>{t("Discord Server ID")} <input name="discord_server_id" /></label>{error && <Notice tone="error">{displayError(error)}</Notice>}<button className="button button--primary" disabled={submitting} type="submit"><Plus size={16} />{submitting ? t("Creating…") : t("Create group")}</button></form></section></div>;
}
