import {t} from "../lib/i18n";
import { FurnaceLevel } from "../components/FurnaceLevel";
import { Swords, Crosshair } from "lucide-react";
import { ArrowLeft, History, ShieldCheck, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { MembershipEditor } from "../components/MembershipReview";
import { PlayerActivity } from "../components/PlayerActivity";
import { ErrorState, LoadingState } from "../components/Feedback";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { api } from "../lib/api";
import { useGroupContext } from "../lib/group-context";
import { formatTimestamp, formatFurnaceLevel, formatAllianceRank } from "../lib/format";
import { navigate } from "../lib/router";
import type { Player } from "../lib/types";

export function PlayerProfilePage({ fid }: { fid: string }) {
  const { selectedGroup, alliances } = useGroupContext();
  const {canEdit}=useAuth();
  const [membershipRefresh,setMembershipRefresh]=useState(0);
  const [player, setPlayer] = useState<Player | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setPlayer(null);
    setError("");
    if (selectedGroup) api.player(selectedGroup.id, fid).then(value => { if (active) setPlayer(value); }).catch(requestError => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [fid, selectedGroup,membershipRefresh]);
  if (!selectedGroup) return <div className="page"><LoadingState label={t("Selecting group")} /></div>;
  if (error) return <div className="page"><ErrorState message={error} action={<button className="button button--quiet" onClick={() => navigate("/players")}>{t("Return to players")}</button>} /></div>;
  if (!player || player.fid !== fid) return <div className="page"><LoadingState label={t("Loading player record")} /></div>;
  const alliance = player.primary_alliance_name ?? (player.group_status==="archived"?t("Outside tracked alliances"):null);
  const rank = formatAllianceRank(player.alliance_rank);
  return (
    <div className="page player-profile">
      <button className="back-link back-link--page" onClick={() => navigate("/players")}><ArrowLeft size={18} />{t("Players")}</button>
      <header className="profile-header">
        <PlayerAvatar url={player.avatar_url} large />
        <div className="profile-identity">
          <span className="mono">ID {player.fid}</span>
          <h1>{player.nickname ?? t("Nickname unconfirmed")}</h1>
          <p className={player.group_status === "unconfirmed" || !alliance ? "profile-affiliation-unconfirmed" : undefined}>{player.group_status === "unconfirmed" ? t("Unconfirmed alliance") : alliance ?? t("Alliance unconfirmed")}</p>
        </div>
      </header>
      <div className="profile-layout">
        <div className="profile-empty-stack">
          <section className="data-panel player-game-panel">
            <div className="section-header"><div><h2>{t("Game profile")}</h2><p>{player.stats_observed_at ? t("Updated {date}",{date:formatTimestamp(player.stats_observed_at)}) : t("Latest available game data")}</p></div><History size={18} aria-hidden="true" /></div>
            <div className="profile-stats">
              <div className="player-metric-primary"><small className="game-label"><Swords size={16} aria-hidden="true"/><span>{t("Power")}</span></small><strong>{player.power?.toLocaleString() ?? "—"}</strong></div>
              <div className="player-metric-primary"><small className="game-label"><Crosshair size={16} aria-hidden="true"/><span>{t("Kills")}</span></small><strong>{player.kills?.toLocaleString() ?? "—"}</strong></div>
              <div><small>{t("Furnace")}</small><strong><FurnaceLevel level={player.furnace_level}/></strong></div>
              <div><small>{t("Alliance rank")}</small><strong className={"roster-rank roster-rank--" + rank.toLowerCase()}>{rank}</strong></div>
              <div><small>{t("State")}</small><strong>{player.state_id ?? "—"}</strong></div>
              <div><small>{t("Home alliance")}</small><strong>{alliance ?? "—"}</strong></div><div><small>{t("Last known alliance")}</small><strong>{player.observed_alliance_name??"—"}</strong>{player.stats_observed_at&&<span className="table-subline">{formatTimestamp(player.stats_observed_at)}</span>}</div>
            </div>
          </section>
          {!!player.nickname_history?.length && <section className="data-panel">
            <div className="section-header"><div><h2>{t("Nickname history")}</h2></div></div>
            <div className="history-list">{player.nickname_history.map(name => <div key={name.nickname + "-" + name.valid_from}><strong>{name.nickname}</strong><span>{formatTimestamp(name.valid_from)} — {name.valid_to ? formatTimestamp(name.valid_to) : t("Current")}</span></div>)}</div>
          </section>}
        </div>
        <div className="profile-empty-stack">
          {!!player.stat_history?.length && <section className="data-panel">
            <div className="section-header"><div><h2>{t("Game history")}</h2></div></div>
            <div className="history-list">{player.stat_history.map(entry => <div key={entry.source_observed_at + "-" + entry.alliance_id}><strong>{t("{power} power · {kills} kills",{power:entry.power?.toLocaleString()??"—",kills:entry.kills?.toLocaleString()??"—"})}</strong><span>{t("{date} · Furnace {level} · rank {rank}",{date:formatTimestamp(entry.source_observed_at),level:formatFurnaceLevel(entry.furnace_level),rank:formatAllianceRank(entry.alliance_rank)})}</span></div>)}</div>
          </section>}
          {!!player.home_history?.length&&<section className="data-panel"><div className="section-header"><div><h2>{t("Home membership history")}</h2></div></div><div className="history-list">{player.home_history.map(h=><div key={h.id}><strong>{h.alliance_name??(h.confirmed_outside?t("Outside tracked alliances"):t("Unknown"))}</strong><span>{h.effective_observed_at.slice(0,10)} — {h.ended_observed_at?.slice(0,10)??t("Current")} · {t(h.source_type==="manual"?"Manual":"Observed")}</span></div>)}</div></section>}
          {canEdit&&<section className="data-panel"><details><summary>{t("Manage membership")}</summary><MembershipEditor key={selectedGroup.id+":"+fid} groupId={selectedGroup.id} fid={fid} alliances={alliances} onChanged={()=>setMembershipRefresh(n=>n+1)}/></details></section>}
          {!!player.membership_history?.length && <section className="data-panel">
            <div className="section-header"><div><h2>{t("Membership observations")}</h2></div></div>
            <div className="history-list">{player.membership_history.map(entry => <div key={entry.alliance_tag + "-" + entry.observed_at}><strong>{entry.alliance_name}</strong><span>{formatTimestamp(entry.observed_at)}</span></div>)}</div>
          </section>}
          
          <div className="principle-rail"><TrendingUp /><span><strong>{t("Separate dimensions")}</strong><small>{t("Contribution, attendance, and reliability remain separate; Overall is an advisory screening index.")}</small></span></div>
          <div className="principle-rail"><ShieldCheck /><span><strong>{t("Unknown stays unknown")}</strong><small>{t("Missing from a partial leaderboard never becomes zero.")}</small></span></div>
        </div>
      </div>
      <PlayerActivity key={selectedGroup.id+":"+fid+":"+membershipRefresh} groupId={selectedGroup.id} fid={fid} />
    </div>
  );
}
