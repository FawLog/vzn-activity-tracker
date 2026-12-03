import {useEffect, useRef, useState, type Dispatch, type SetStateAction} from "react";
import {RefreshCw} from "lucide-react";
import {api} from "../lib/api";
import {formatTimestamp} from "../lib/format";
import {t} from "../lib/i18n";
import type {Player, PlayerGameRefreshState} from "../lib/types";

export function PlayerGameRefresh({groupId, fid, state, setPlayer}: {
  groupId: string;
  fid: string;
  state: PlayerGameRefreshState;
  setPlayer: Dispatch<SetStateAction<Player | null>>;
}) {
  const request = useRef<AbortController | null>(null);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Date.now);
  const queued = state.status === "queued";
  const until = state.allowed_at ? Date.parse(state.allowed_at) : 0;
  useEffect(() => {
    const delay = until - Date.now();
    if (delay <= 0) return;
    const timeout = window.setTimeout(() => setNow(Date.now()), delay + 100);
    return () => window.clearTimeout(timeout);
  }, [until]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!queued) return;
    const controller = new AbortController();
    const end = Date.now() + 5 * 60_000;
    let timer: number;
    const check = async () => {
      try {
        const latest = await api.player(groupId, fid, true, controller.signal);
        if (!controller.signal.aborted) {
          setPlayer(current => current?.fid === fid ? latest : current);
          if (latest.game_refresh?.status !== "queued") return;
        }
      } catch {
        // A temporary connection failure does not invalidate the queued job.
      }
      if (!controller.signal.aborted && Date.now() < end) timer = window.setTimeout(check, 8000);
    };
    timer = window.setTimeout(check, 8000);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [queued, groupId, fid, setPlayer]);

  async function refresh() {
    if (request.current || queued || until > Date.now()) return;
    const controller = new AbortController();
    request.current = controller;
    setPosting(true);
    setError(false);
    try {
      const result = await api.refreshPlayerGame(groupId, fid, controller.signal);
      if (!controller.signal.aborted) {
        setNow(Date.now());
        setPlayer(current => current?.fid === fid ? {...current, game_refresh:result} : current);
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPosting(false);
    }
  }

  return <div className="player-refresh">
    <button className="button button--quiet" type="button" disabled={posting || queued || until > now} onClick={refresh}>
      <RefreshCw size={16} aria-hidden="true"/>{t("Refresh game data")}
    </button>
    <div role="status" className="table-subline">
      {error ? t("Could not request an update.") : posting || queued ? t("Waiting for Whiteout Stats…") :
        state.status === "updated" ? t("Game data updated.") :
        state.status === "unchanged" ? t("Whiteout Stats has no newer snapshot yet.") :
        state.status === "unavailable" ? t("Whiteout Stats did not return fresh data.") : null}
    </div>
    {!queued && !posting && state.allowed_at && until > now &&
      <small className="table-subline">{t("Next request after {date}",{date:formatTimestamp(state.allowed_at)})}</small>}
  </div>;
}
