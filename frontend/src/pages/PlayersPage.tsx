import {t} from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { FurnaceLevel } from "../components/FurnaceLevel";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, UserPlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback";
import { MembershipReview } from "../components/MembershipReview";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { PageHeader, SectionHeader } from "../components/Page";
import { api, type PlayerAffiliationFilter } from "../lib/api";
import { formatAllianceRank } from "../lib/format";
import { useGroupContext } from "../lib/group-context";
import { navigate } from "../lib/router";
import type { Player } from "../lib/types";

type SortColumn = "nickname" | "fid" | "power" | "kills" | "furnace_level" | "alliance_rank";
type SortDirection = "asc" | "desc";
type RosterSort = { column: SortColumn; direction: SortDirection };
const ROSTER_SORT_KEY = "vzn-roster-sort";
const SORT_COLUMNS: readonly SortColumn[] = ["nickname", "fid", "power", "kills", "furnace_level", "alliance_rank"];
const DEFAULT_SORT: RosterSort = { column: "power", direction: "desc" };

function readRosterSort(): RosterSort {
  try {
    const saved = JSON.parse(localStorage.getItem(ROSTER_SORT_KEY) ?? "null");
    if (saved && SORT_COLUMNS.includes(saved.column) && (saved.direction === "asc" || saved.direction === "desc")) return saved;
  } catch { /* Storage may be unavailable or contain an old value. */ }
  return DEFAULT_SORT;
}


type AffiliationSelection = "current" | "former" | "tracked";

function toPlayerFilter(selection: AffiliationSelection): PlayerAffiliationFilter {
  return { mode: selection };
}

export function PlayersPage() {
  const {canEdit,canManage}=useAuth();
  const { selectedGroup, alliances } = useGroupContext();
  const [membershipRefresh,setMembershipRefresh]=useState(0);
  const initialQuery = new URLSearchParams(window.location.search).get("q") ?? "";
  const [query, setQuery] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [rosterSort, setRosterSort] = useState<RosterSort>(readRosterSort);
  const { column: sort, direction } = rosterSort;
  const [selection, setSelection] = useState<AffiliationSelection>(initialQuery ? "tracked" : "current");
  const [selectionGroupId, setSelectionGroupId] = useState<string | null>(null);
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const requestVersion = useRef(0);
  const previousScope = useRef("");
  const [refreshing, setRefreshing] = useState(false);

  const effectiveSelection = selectionGroupId === selectedGroup?.id ? selection : initialQuery ? "tracked" : "current";
  const playerFilter = useMemo(() => toPlayerFilter(effectiveSelection), [effectiveSelection]);

  useEffect(() => {
    if (selectedGroup) {
      setSelection(initialQuery ? "tracked" : "current");
      setSelectionGroupId(selectedGroup.id);
    }
  }, [selectedGroup?.id, initialQuery]);

  useEffect(() => {
    const version = ++requestVersion.current;
    const scope = JSON.stringify([selectedGroup?.id, submittedQuery, playerFilter]);
    if (scope !== previousScope.current) setPlayers(null);
    previousScope.current = scope;
    setLoadingMore(false);
    setError("");
    if (!selectedGroup) { setRefreshing(false); return; }
    setRefreshing(true);
    api.players(selectedGroup.id, submittedQuery, sort, direction, playerFilter).then((result) => {
      if (requestVersion.current === version) { setPlayers(result.items); setTotal(result.total); }
    }).catch((requestError) => {
      if (requestVersion.current === version) setError(requestError.message);
    }).finally(() => {
      if (requestVersion.current === version) setRefreshing(false);
    });
    return () => { requestVersion.current++; };
  }, [selectedGroup, submittedQuery, sort, direction, playerFilter,membershipRefresh]);

  if (!selectedGroup) return <div className="page players-page"><EmptyState title={t("No active group")} description={t("Set up a group before viewing its roster.")} action={canManage&&<button className="button button--primary" onClick={() => navigate("/onboarding")}>{t("Start setup")}</button>} /></div>;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmittedQuery(query.trim());
  };

  const selectAffiliation = (value: AffiliationSelection) => {
    setSelectionGroupId(selectedGroup.id);
    setSelection(value);
  };

  const loadMore = async () => {
    if (!selectedGroup || !players || loadingMore || refreshing) return;
    const version = requestVersion.current;
    setLoadingMore(true);
    try {
      const result = await api.players(selectedGroup.id, submittedQuery, sort, direction, playerFilter, 100, players.length);
      if (requestVersion.current === version) {
        setPlayers([...players, ...result.items]);
        setTotal(result.total);
      }
    } catch (requestError) {
      if (requestVersion.current === version) setError(requestError instanceof Error ? requestError.message : "Unable to load more players");
    } finally {
      if (requestVersion.current === version) setLoadingMore(false);
    }
  };

  const sortHeader = (column: SortColumn, label: string) => {
    const active = sort === column;
    const Icon = active ? (direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th scope="col" aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : undefined}>
        <button type="button" className="roster-sort" onClick={() => {
          const next: RosterSort = { column, direction: active ? (direction === "asc" ? "desc" : "asc") : (column === "nickname" || column === "fid" ? "asc" : "desc") };
          setRosterSort(next);
          try { localStorage.setItem(ROSTER_SORT_KEY, JSON.stringify(next)); } catch { /* Sorting still works without storage. */ }
        }}>
          {label}<Icon size={12} aria-hidden="true" />
        </button>
      </th>
    );
  };

  return (
    <div className="page players-page">
      <PageHeader title={t("Players")} description={t("Current and former primary alliance members in {group}. Temporary Bear visits do not change home membership.",{group:selectedGroup.name})} action={canEdit&&<button className="button button--primary" onClick={() => navigate("/admin?mode=players")}><UserPlus size={17} />{t("Add player")}</button>} />
      {canEdit&&<MembershipReview key={selectedGroup.id} groupId={selectedGroup.id} alliances={alliances} onChanged={()=>setMembershipRefresh(n=>n+1)}/>}
      <div className="toolbar roster-toolbar">
        <form className="roster-search-form" onSubmit={submit}><div className="filter-search"><Search size={18} aria-hidden="true"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search ID or nickname")} aria-label={t("Search players")} /></div><button type="submit" className="button button--secondary">{t("Search")}</button></form>
        <label className="select-control"><span>{t("Membership")}</span><select aria-label={t("Roster membership")} value={effectiveSelection} onChange={(event) => selectAffiliation(event.target.value as AffiliationSelection)}><option value="current">{t("Current")}</option><option value="former">{t("Former")}</option><option value="tracked">{t("All tracked")}</option></select></label>
      </div>
      {error ? <ErrorState message={error} /> : !players ? <LoadingState label={t("Loading roster")} /> : players.length === 0 ? (
        <EmptyState title={t(submittedQuery?"No matching players":"No players in this view")} description={t(submittedQuery?"Try a different ID or nickname.":effectiveSelection==="former"?"No former primary alliance members are recorded.":canEdit?"Confirmed primary members appear after roster synchronization.":"No confirmed primary members in this view.")} action={canEdit && !submittedQuery && effectiveSelection === "current" && <button className="button button--primary" onClick={() => navigate("/admin?mode=players")}>{t("Add player")}</button>} />
      ) : (
        <section className="data-panel data-panel--page roster-panel" aria-label={t("Player roster")} aria-busy={refreshing}>
          <SectionHeader title={t("Player roster")} description={t("{shown} of {total} matching player profiles",{shown:players.length.toLocaleString(),total:total.toLocaleString()})}/>
          <div className="table-wrap roster-table" role="region" aria-label={t("Scrollable player roster")} tabIndex={0}><table><thead><tr>{sortHeader("nickname", "Nickname")}{sortHeader("fid", "ID")}{sortHeader("power", "Power")}{sortHeader("kills", "Kills")}{sortHeader("furnace_level", "Furnace")}{sortHeader("alliance_rank", "Rank")}<th>{t("Home / last known alliance")}</th><th aria-label={t("Open record")} /></tr></thead><tbody>{players.map((player) => <tr key={player.fid} className="clickable-row"><td><button className="table-link roster-player" onClick={() => navigate(`/players/${encodeURIComponent(player.fid)}`)}><PlayerAvatar url={player.avatar_url} /><span className="roster-player-name" dir="auto" title={player.nickname ?? undefined}>{player.nickname ?? t("Nickname unconfirmed")}</span></button></td><td className="mono">{player.fid}</td><td className="number-cell">{player.power?.toLocaleString() ?? "—"}</td><td className="number-cell">{player.kills?.toLocaleString() ?? "—"}</td><td className="roster-furnace"><FurnaceLevel level={player.furnace_level}/></td><td><span className={`roster-rank roster-rank--${formatAllianceRank(player.alliance_rank).toLowerCase()}`}>{formatAllianceRank(player.alliance_rank)}</span></td><td>{player.primary_alliance_name ?? t(player.group_status==="archived"?"Outside tracked alliances":"Unknown")}{player.observed_alliance_name&&player.observed_alliance_name!==player.primary_alliance_name&&<small className="table-subline">{t("Last known: {name}",{name:player.observed_alliance_name})}</small>}</td><td className="row-arrow" aria-hidden="true">→</td></tr>)}</tbody></table></div>
          {players.length < total ? <div className="roster-pagination"><button className="button button--quiet" disabled={loadingMore || refreshing} onClick={() => void loadMore()}>Load more ({players.length} of {total})</button></div> : null}
        </section>
      )}
    </div>
  );
}
