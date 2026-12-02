import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import { Search } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import type { AlliancePreview } from "../lib/types";
import { Notice } from "./Feedback";

interface AllianceConnectionProps {
  stateId: string;
  tag: string;
  onConfirmed: (token: string) => void;
  confirmed: boolean;
}

export function AllianceConnection({ stateId, tag, onConfirmed, confirmed }: AllianceConnectionProps) {
  const [preview, setPreview] = useState<AlliancePreview | null>(null);
  const [finding, setFinding] = useState(false);

  const find = async () => {
    setFinding(true);
    onConfirmed("");
    try {
      setPreview(await api.previewAlliance(stateId, tag));
    } catch (error) {
      setPreview({ status: "failed", message: error instanceof Error ? error.message : "Unable to find alliance." });
    } finally {
      setFinding(false);
    }
  };

  if (confirmed) return <Notice tone="success">{t("WhiteoutStats alliance confirmed. It will be imported immediately after saving.")}</Notice>;
  return <div className="alliance-connection"><button className="button button--secondary" type="button" disabled={!stateId || !tag || finding} onClick={() => void find()}><Search size={15} />{finding ? t("Finding…") : t("Find alliance")}</button>{preview?.status === "success" && preview.alliance ? <div className="sync-panel"><strong>{preview.alliance.name ?? t("Unnamed alliance")} · {preview.alliance.tag ?? "—"}</strong><small>{t("State {state} · Alliance ID {id}",{state:preview.alliance.state_id ?? "—",id:preview.alliance.aid})}</small>{preview.alliance.flag_url ? <img className="alliance-flag" src={preview.alliance.flag_url} alt="" /> : null}<span>{t("Leader: {leader} · Members: {members}",{leader:preview.alliance.leader_name ?? "—",members:preview.alliance.member_count ?? "—"})}</span><span>{t("Power: {power} · State rank: {rank}",{power:preview.alliance.power ?? "—",rank:preview.alliance.power_rank ? `#${preview.alliance.power_rank}` : "—"})}</span><div className="alliance-inline-form__actions"><button className="button button--primary" type="button" onClick={() => onConfirmed(preview.confirmation_token ?? "")}>{t("Confirm alliance")}</button><button className="button button--quiet" type="button" onClick={() => setPreview(null)}>{t("Not my alliance")}</button></div></div> : null}{preview && preview.status !== "success" ? <Notice tone={preview.status === "not_configured" ? "success" : "error"}>{displayError(preview.message ?? "Alliance was not found.")}</Notice> : null}</div>;
}
