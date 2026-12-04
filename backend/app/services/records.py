"""Explicit, group-scoped data-access operations for roster, events, and audit records."""

from __future__ import annotations

import sqlite3
import uuid
from typing import Any

from ..database import connection, transaction
from ..schemas import EventCreate, PlayerCreate
from .whiteoutstats import normalize_avatar_url
from .player_game_details import read_cached, read_refresh
from .alliance_scope import managed_bear_fids, managed_event_fids, managed_roster_condition, resolve_alliance_scope
from . import analytics

PLAYER_SORT_COLUMNS = {
    "fid": "pgp.player_fid",
    "nickname": "pno.nickname",
    "created_at": "pgp.created_at",
    "power": "wsp.power",
    "kills": "wsp.kills",
    "furnace_level": "wsp.furnace_level",
    "alliance_rank": "CASE UPPER(TRIM(wsp.alliance_rank)) "
    "WHEN '1' THEN 1 WHEN 'R1' THEN 1 WHEN '2' THEN 2 WHEN 'R2' THEN 2 "
    "WHEN '3' THEN 3 WHEN 'R3' THEN 3 WHEN '4' THEN 4 WHEN 'R4' THEN 4 "
    "WHEN '5' THEN 5 WHEN 'R5' THEN 5 END",
}
EVENT_SORT_COLUMNS = {"occurred_on": "e.occurred_on", "event_type": "e.event_type", "status": "e.status"}


def _group_exists(database: sqlite3.Connection, group_id: str) -> bool:
    return bool(database.execute("SELECT 1 FROM alliance_groups WHERE id = ?", (group_id,)).fetchone())


def _group_status(database: sqlite3.Connection, group_id: str) -> str | None:
    row = database.execute("SELECT status FROM alliance_groups WHERE id = ?", (group_id,)).fetchone()
    return str(row["status"]) if row else None


def _alliance_in_group(database: sqlite3.Connection, group_id: str, alliance_id: str) -> bool:
    return bool(
        database.execute(
            "SELECT 1 FROM alliances WHERE id = ? AND group_id = ?", (alliance_id, group_id)
        ).fetchone()
    )


def overview(database_path: str, group_id: str, alliance_id: str | None = None, *, published_only: bool = False, managed: bool = False) -> dict[str, Any] | None:
    with connection(database_path) as database:
        database.execute("BEGIN")
        if not _group_exists(database, group_id):
            return None
        selected_alliance = alliance_id
        if managed:
            selected_alliance = resolve_alliance_scope(database, group_id).require_event_owner(alliance_id)
        if selected_alliance and not _alliance_in_group(database, group_id, selected_alliance):
            raise ValueError("Alliance does not belong to this group")
        if selected_alliance is None:
            primary = database.execute(
                "SELECT id FROM alliances WHERE group_id = ? AND alliance_type = 'primary'", (group_id,)
            ).fetchone()
            selected_alliance = str(primary["id"]) if primary else None
        roster_condition, roster_args = managed_roster_condition("current", selected_alliance) if managed else ("1=1", ())
        players = database.execute(
            f"SELECT COUNT(*) FROM player_group_profiles pgp WHERE group_id = ? AND {roster_condition}",
            (group_id, *roster_args),
        ).fetchone()[0]
        event_scope = selected_alliance if managed else None
        events = database.execute(
            """
            SELECT COUNT(*) FROM events e JOIN alliances a ON a.id = e.alliance_id
            WHERE a.group_id = ? AND (? IS NULL OR e.alliance_id = ?) AND e.correction_of IS NULL AND (?=0 OR e.status='published')
            """,
            (group_id,event_scope,event_scope,int(published_only)),
        ).fetchone()[0]
        published = database.execute(
            """
            SELECT COUNT(*) FROM events e JOIN alliances a ON a.id = e.alliance_id
            WHERE a.group_id = ? AND (? IS NULL OR e.alliance_id = ?) AND e.status = 'published'
            """,
            (group_id,event_scope,event_scope),
        ).fetchone()[0]
        def recent_records(only_published):
            rows = database.execute(
                """
                SELECT e.id, e.alliance_id, a.name AS alliance_name, e.event_type, e.occurred_on,
                       e.status, e.created_at, e.updated_at, e.bear_cycle_complete
                FROM events e JOIN alliances a ON a.id = e.alliance_id
                WHERE a.group_id = ? AND (? IS NULL OR e.alliance_id = ?)
                  AND e.correction_of IS NULL AND (?=0 OR e.status='published')
                ORDER BY e.occurred_on DESC, e.created_at DESC, e.id DESC
                LIMIT 5
                """,
                (group_id,event_scope,event_scope,int(only_published)),
            ).fetchall()
            return [{**dict(row), **event_participation_summary(database, row)} for row in rows]

        recent = recent_records(published_only)
        recent_published = recent if published_only or all(row["status"] == "published" for row in recent) else recent_records(True)
        snapshot = None
        previous_snapshot = None
        if selected_alliance:
            snapshot = database.execute(
                """SELECT external_name, external_tag, state_id, power, member_count, power_rank, leader_name,
                          flag_url, source_observed_at, received_at
                   FROM alliance_stat_snapshots WHERE alliance_id = ?
                   ORDER BY source_observed_at DESC, id DESC LIMIT 1""",
                (selected_alliance,),
            ).fetchone()
            previous_snapshot = database.execute(
                """SELECT power, source_observed_at FROM alliance_stat_snapshots WHERE alliance_id = ?
                   ORDER BY source_observed_at DESC, id DESC LIMIT 1 OFFSET 1""",
                (selected_alliance,),
            ).fetchone()
    alliance_stats = dict(snapshot) if snapshot else None
    if alliance_stats:
        alliance_stats["flag_url"] = normalize_avatar_url(alliance_stats["flag_url"])
        alliance_stats["previous_source_observed_at"] = previous_snapshot["source_observed_at"] if previous_snapshot else None
        alliance_stats["power_change"] = (alliance_stats["power"] - previous_snapshot["power"]
                                          if previous_snapshot and alliance_stats["power"] is not None and previous_snapshot["power"] is not None else None)
        if published_only:
            for field in ("received_at", "source_observed_at", "previous_source_observed_at"):
                alliance_stats.pop(field, None)
    return {"players": players, "events": events, "published_events": published, "recent_events": recent,
            "recent_published_events": recent_published, "alliance": alliance_stats}


def list_players(
    database_path: str,
    group_id: str,
    *,
    alliance_id: str | None = None,
    affiliation: str | None = None,
    query: str = "",
    sort: str = "nickname",
    direction: str = "asc",
    limit: int = 100,
    offset: int = 0,
    include_aliases: bool = False,
) -> dict[str, Any] | None:
    sort_column = PLAYER_SORT_COLUMNS.get(sort, "pno.nickname")
    sort_direction = "DESC" if direction == "desc" else "ASC"
    pattern = f"%{query.strip()}%"
    filter_mode = affiliation or ("alliance" if alliance_id else "all")
    if filter_mode not in {"all", "alliance", "unconfirmed", "current", "former", "tracked"}:
        raise ValueError("Unknown player affiliation filter")
    with connection(database_path) as database:
        if not _group_exists(database, group_id):
            return None
        if filter_mode == "alliance" and not alliance_id:
            raise ValueError("Alliance filter requires an alliance")
        if filter_mode == "alliance" and not _alliance_in_group(database, group_id, alliance_id):
            raise ValueError("Alliance does not belong to this group")
        parameters: list[str | None] = [group_id]
        if filter_mode in {"current", "former", "tracked"}:
            primary_id = resolve_alliance_scope(database, group_id).require_event_owner(alliance_id)
            affiliation_condition, scope_args = managed_roster_condition(filter_mode, primary_id)
            parameters.extend(scope_args)
        else:
            affiliation_condition = {
                "all": "1 = 1",
                "alliance": "pgp.primary_alliance_id = ?",
                "unconfirmed": "pgp.primary_alliance_id IS NULL",
            }[filter_mode]
            if filter_mode == "alliance":
                parameters.append(alliance_id)
        parameters.extend([query.strip(), pattern, pattern])
        total = database.execute(
            f"""SELECT COUNT(*) FROM player_group_profiles pgp
            LEFT JOIN player_nickname_observations pno ON pno.id = (
                SELECT observation.id FROM player_nickname_observations observation
                WHERE observation.player_fid = pgp.player_fid AND observation.group_id = pgp.group_id
                ORDER BY observation.observed_at DESC, observation.id DESC LIMIT 1)
            WHERE pgp.group_id = ? AND {affiliation_condition}
              AND (? = '' OR pgp.player_fid LIKE ? OR pno.nickname LIKE ?)""",
            parameters,
        ).fetchone()[0]
        rows = database.execute(
            f"""
            SELECT pgp.player_fid AS fid, pno.nickname, pgp.created_at, pgp.updated_at,
                   pgp.status AS group_status, pgp.primary_alliance_id,
                   primary_alliance.name AS primary_alliance_name,
                   wsp.power, wsp.kills, wsp.furnace_level, wsp.alliance_rank, wsp.state_id, wsp.avatar_url,
                   source_alliance.name AS observed_alliance_name
            FROM player_group_profiles pgp
            LEFT JOIN alliances primary_alliance
              ON primary_alliance.id = pgp.primary_alliance_id
             AND primary_alliance.group_id = pgp.group_id
            LEFT JOIN player_nickname_observations pno ON pno.id = (
                SELECT observation.id
                FROM player_nickname_observations observation
                WHERE observation.player_fid = pgp.player_fid
                  AND observation.group_id = pgp.group_id
                ORDER BY observation.observed_at DESC, observation.id DESC
                LIMIT 1
            )
            LEFT JOIN player_whiteoutstats_profiles wsp
              ON wsp.player_fid = pgp.player_fid AND wsp.group_id = pgp.group_id
            LEFT JOIN alliances source_alliance ON source_alliance.id = wsp.source_alliance_id
            WHERE pgp.group_id = ?
              AND {affiliation_condition}
              AND (? = '' OR pgp.player_fid LIKE ? OR pno.nickname LIKE ?)
            ORDER BY {sort_column} {sort_direction} NULLS LAST, pgp.player_fid ASC
            LIMIT ? OFFSET ?
            """,
            (*parameters, limit, offset),
        ).fetchall()
        aliases = {}
        if include_aliases and rows:
            fids = [r["fid"] for r in rows]
            marks = ",".join("?" for _ in fids)
            for alias in database.execute(f"SELECT DISTINCT player_fid,nickname FROM player_nickname_observations WHERE group_id=? AND player_fid IN ({marks}) ORDER BY player_fid,nickname", (group_id,*fids)):
                aliases.setdefault(alias["player_fid"], []).append(alias["nickname"])
    items: list[dict[str, Any]] = []
    external_fields = {"power", "kills", "furnace_level", "alliance_rank", "state_id", "observed_alliance_name", "avatar_url"}
    for row in rows:
        item = dict(row)
        if include_aliases:
            item["nickname_aliases"] = [alias for alias in aliases.get(item["fid"], []) if alias != item["nickname"]]
        for field in external_fields:
            if item[field] is None:
                item.pop(field)
        items.append(item)
    return {"items": items, "total": int(total), "limit": limit, "offset": offset}


def get_player(database_path: str, group_id: str, fid: str, *, managed: bool = False, game_details: bool = False, game_refresh: bool = False) -> dict[str, Any] | None:
    with connection(database_path) as database:
        if managed:
            if not _group_exists(database, group_id):
                return None
            primary_id = resolve_alliance_scope(database, group_id).primary_alliance_id
            condition, args = managed_roster_condition("tracked", primary_id)
            if not database.execute(
                f"SELECT 1 FROM player_group_profiles pgp WHERE group_id=? AND player_fid=? AND {condition}",
                (group_id, fid, *args),
            ).fetchone():
                return None
        profile = database.execute(
            """
            SELECT pgp.player_fid AS fid, pno.nickname, pgp.created_at, pgp.updated_at, pgp.status AS group_status,
                   pgp.primary_alliance_id, a.name AS primary_alliance_name,
                   wsp.uid, wsp.power, wsp.kills, wsp.furnace_level, wsp.alliance_rank, wsp.state_id,
                   wsp.avatar_url, wsp.observed_at AS stats_observed_at, observed.name AS observed_alliance_name
            FROM player_group_profiles pgp
            LEFT JOIN alliances a ON a.id = pgp.primary_alliance_id AND a.group_id = pgp.group_id
            LEFT JOIN player_nickname_observations pno ON pno.id = (
                SELECT observation.id
                FROM player_nickname_observations observation
                WHERE observation.player_fid = pgp.player_fid
                  AND observation.group_id = pgp.group_id
                ORDER BY observation.observed_at DESC, observation.id DESC
                LIMIT 1
            )
            LEFT JOIN player_whiteoutstats_profiles wsp ON wsp.player_fid = pgp.player_fid AND wsp.group_id = pgp.group_id
            LEFT JOIN alliances observed ON observed.id = wsp.source_alliance_id
            WHERE pgp.group_id = ? AND pgp.player_fid = ?
            """,
            (group_id, fid),
        ).fetchone()
        if profile is None:
            return None
        nicknames = database.execute(
            """
            SELECT nickname, observed_at AS valid_from, NULL AS valid_to
            FROM player_nickname_observations
            WHERE player_fid = ? AND group_id = ?
            ORDER BY observed_at DESC, id DESC
            """,
            (fid, group_id),
        ).fetchall()
        statistics = database.execute(
            """SELECT power, kills, furnace_level, alliance_rank, state_id, source_observed_at, received_at, alliance_id
               FROM player_game_stat_snapshots WHERE player_fid = ? AND group_id = ?
               ORDER BY source_observed_at DESC, id DESC LIMIT 90""",
            (fid, group_id),
        ).fetchall()
        memberships = database.execute(
            """SELECT mo.observed_at, mo.confidence, a.name AS alliance_name, a.tag AS alliance_tag
               FROM player_membership_observations mo JOIN alliances a ON a.id = mo.alliance_id
               WHERE mo.player_fid = ? AND mo.group_id = ? ORDER BY mo.observed_at DESC, mo.id DESC LIMIT 90""",
            (fid, group_id),
        ).fetchall()
        home_history = database.execute("""SELECT h.id,h.alliance_id,a.name AS alliance_name,h.effective_observed_at,
            h.ended_observed_at,h.source_type,CASE WHEN h.alliance_id IS NULL AND h.source_type IN ('manual','transition_rule')
              AND h.source_transition_id IS NOT NULL THEN 1 ELSE 0 END AS confirmed_outside
            FROM player_primary_alliance_history h LEFT JOIN alliances a ON a.id=h.alliance_id
            WHERE h.group_id=? AND h.player_fid=? ORDER BY h.effective_observed_at DESC,h.id DESC""",(group_id,fid)).fetchall()
        details = read_cached(database, group_id, fid) if game_details else None
        refresh = read_refresh(database, group_id, fid) if game_refresh else None
    result = dict(profile)
    if game_details:
        result["game_details"] = details
    if game_refresh:
        result["game_refresh"] = refresh
    result["home_history"] = [dict(row) for row in home_history]
    result["nickname_history"] = [dict(row) for row in nicknames]
    result["stat_history"] = [dict(row) for row in statistics]
    result["membership_history"] = [dict(row) for row in memberships]
    return result


def create_player(database_path: str, group_id: str, payload: PlayerCreate) -> dict[str, Any]:
    try:
        with transaction(database_path) as database:
            group_status = _group_status(database, group_id)
            if group_status is None:
                raise LookupError("Group not found")
            if group_status != "active":
                raise ValueError("Cannot add a player to an archived group")
            existing = database.execute("SELECT 1 FROM players WHERE fid = ?", (payload.fid,)).fetchone()
            if existing is None:
                database.execute("INSERT INTO players(fid, nickname) VALUES (?, ?)", (payload.fid, payload.nickname))
                database.execute(
                    "INSERT INTO player_nicknames(player_fid, nickname) VALUES (?, ?)",
                    (payload.fid, payload.nickname),
                )
            database.execute(
                """
                INSERT INTO player_group_profiles(player_fid, group_id, status, source_type)
                VALUES (?, ?, 'unconfirmed', 'manual')
                """,
                (payload.fid, group_id),
            )
            database.execute(
                """
                INSERT INTO player_nickname_observations(player_fid, group_id, nickname, observed_at, source_type)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP, 'manual')
                """,
                (payload.fid, group_id, payload.nickname),
            )
            database.execute(
                """
                INSERT INTO audit_log(action, entity_type, entity_id, actor)
                VALUES ('created', 'player_group_profile', ?,vzn_actor())
                """,
                (f"{group_id}:{payload.fid}",),
            )
    except sqlite3.IntegrityError as error:
        raise ValueError("This player already belongs to the selected group") from error
    player = get_player(database_path, group_id, payload.fid)
    if player is None:
        raise RuntimeError("Player profile was not persisted")
    return player


def event_participation_summary(db, event):
    """Count distinct positive evidence, not the roster covered by the event."""
    kind, eid = event["event_type"], event["id"]
    if event["status"] == "published" and kind in analytics.TYPES:
        group_id = db.execute("SELECT group_id FROM alliances WHERE id=?", (event["alliance_id"],)).fetchone()[0]
        sessions, entries, finalized = analytics.published_event_projection(db, group_id, event)
        metrics = analytics.aggregate(entries, kind)
        registration_complete = bool(sessions) and all(s["registration_complete"] for s in sessions)
        if kind == "alliance_championship":
            count, label, complete = metrics["registration"]["positive"], "Registered", registration_complete
        elif kind == "alliance_mobilization":
            count = sum(any(s["metrics"].get("points", 0) > 0 and s["eligibility"] != "no_duty" for s in e["sessions"]) for e in entries)
            label, complete = "Scored", bool(sessions) and all(s["results_complete"] and s["roster_complete"] for s in sessions)
        else:
            count, label = metrics["attendance"]["positive"], "Attended"
            complete = finalized and (bool(event["bear_cycle_complete"]) if kind == "bear_trap" else
                {s["session_key"] for s in sessions} == {"legion_1", "legion_2"} and all(s["registration_complete"] and s["results_complete"] for s in sessions))
        registered_count = (metrics["registration"]["positive"] if kind in ("foundry", "canyon") and registration_complete
            and {s["session_key"] for s in sessions} == {"legion_1", "legion_2"} else None)
        return {"participant_count": count if sessions else None, "participant_label": label,
                "participant_complete": complete, "registered_count": registered_count}
    sessions = list(db.execute("SELECT * FROM event_sessions WHERE event_id=?", (eid,)))
    registered, attended = set(), set()
    for row in db.execute("""SELECT r.*, m.raw_value AS score
        FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
        LEFT JOIN event_session_metrics m ON m.session_id=r.session_id AND m.player_fid=r.player_fid
          AND m.metric_key=?
        WHERE s.event_id=?""", ({"bear_trap":"damage","alliance_mobilization":"points"}.get(kind,"personal_points"), eid)):
        fid = row["player_fid"]
        if row["eligibility"] == "no_duty":
            continue
        if row["registration"] == "registered":
            registered.add(fid)
        if row["attendance"] in ("excused", "no_duty"):
            continue
        positive_score = row["score"] is not None and row["score"] > 0
        if kind in ("foundry", "alliance_mobilization"):
            present = positive_score
        else:
            present = row["attendance"] == "confirmed_present" or positive_score
        if present:
            attended.add(fid)
    finalized = bool(db.execute("SELECT 1 FROM event_completion_reviews WHERE event_id=?", (eid,)).fetchone()) and event["status"] == "published"
    if finalized and kind in ("bear_trap", "foundry", "canyon"):
        attended = {r["player_fid"] for r in db.execute("SELECT player_fid FROM event_completion_roster WHERE event_id=? AND outcome='positive'", (eid,))}
    if kind == "bear_trap":
        group_id = db.execute("SELECT group_id FROM alliances WHERE id=?", (event["alliance_id"],)).fetchone()[0]
        attended &= managed_bear_fids(db,group_id,event)
    legion_complete = {s["session_key"] for s in sessions} == {"legion_1", "legion_2"}
    registration_complete = bool(sessions) and all(s["registration_complete"] for s in sessions)
    if kind in ("foundry", "canyon"):
        registration_complete = registration_complete and legion_complete
    if kind == "alliance_championship" or kind in ("foundry", "canyon") and event["status"] == "draft":
        count, label, complete = len(registered), "Registered", registration_complete
    elif kind in ("bear_trap", "foundry", "canyon"):
        count, label, complete = len(attended), "Attended", finalized
        if complete and kind=="bear_trap":
            complete=bool(db.execute("SELECT bear_cycle_complete FROM events WHERE id=?",(eid,)).fetchone()[0])
    elif kind == "alliance_mobilization":
        count, label = len(attended), "Scored"
        complete = bool(sessions) and all(s["results_complete"] and s["roster_complete"] for s in sessions)
    else:
        return {"participant_count": None, "participant_label": "Unknown", "participant_complete": False, "registered_count": None}
    return {"participant_count": count if sessions else None, "participant_label": label,
            "participant_complete": complete, "registered_count": len(registered) if kind in ("foundry", "canyon") and event["status"] == "published" and registration_complete else None}


def list_events(
    database_path: str,
    group_id: str,
    alliance_id: str,
    *,
    sort: str = "occurred_on",
    direction: str = "desc",
    published_only: bool = False,
) -> list[dict[str, Any]] | None:
    sort_column = EVENT_SORT_COLUMNS.get(sort, "e.occurred_on")
    sort_direction = "ASC" if direction == "asc" else "DESC"
    with connection(database_path) as database:
        database.execute("BEGIN")
        if not _alliance_in_group(database, group_id, alliance_id):
            return None
        if not database.execute("SELECT 1 FROM alliances WHERE id=? AND group_id=? AND alliance_type='primary'",(alliance_id,group_id)).fetchone():
            return []
        rows = database.execute(
            f"""
            SELECT e.id, e.alliance_id, e.event_type, e.occurred_on, e.status,
                   e.created_at, e.updated_at, e.bear_cycle_complete
            FROM events e LEFT JOIN event_participants ep ON ep.event_id = e.id
            WHERE e.alliance_id = ?
              AND e.correction_of IS NULL AND (?=0 OR e.status='published')
            GROUP BY e.id
            ORDER BY {sort_column} {sort_direction}, e.created_at DESC
            LIMIT 100
            """,
            (alliance_id,int(published_only)),
        ).fetchall()
        return [{**dict(row), **event_participation_summary(database, row)} for row in rows]


def get_event(database_path: str, group_id: str, event_id: str, *, published_only: bool = False) -> dict[str, Any] | None:
    with connection(database_path) as database:
        database.execute("BEGIN")
        event = database.execute(
            """
            SELECT e.id, e.alliance_id, a.name AS alliance_name, e.event_type, e.occurred_on,
                   e.status, e.created_at, e.updated_at, e.correction_of
            FROM events e JOIN alliances a ON a.id = e.alliance_id
            WHERE e.id = ? AND a.group_id = ? AND (?=0 OR (e.status='published' AND a.alliance_type='primary'))
            """,
            (event_id, group_id,int(published_only)),
        ).fetchone()
        if event is None:
            return None
        participants = database.execute(
            """
            SELECT ep.player_fid AS fid,
                   COALESCE((
                       SELECT observation.nickname
                       FROM player_nickname_observations observation
                       WHERE observation.player_fid = ep.player_fid
                         AND observation.group_id = ?
                       ORDER BY observation.observed_at DESC, observation.id DESC
                       LIMIT 1
                   ), 'Nickname unconfirmed') AS nickname,
                   ep.presence_status, ep.roster_role,
                   ep.raw_points, ep.source_complete
            FROM event_participants ep
            WHERE ep.event_id = ? ORDER BY nickname COLLATE NOCASE, ep.player_fid ASC
            """,
            (group_id, event_id),
        ).fetchall()
        if published_only:
            eligible = managed_event_fids(database,group_id,event)
            participants = [row for row in participants if row["fid"] in eligible]
    result = dict(event)
    result["participants"] = [dict(row) for row in participants]
    return result


def create_event(database_path: str, group_id: str, alliance_id: str, payload: EventCreate) -> dict[str, Any]:
    if payload.event_type.value in {"alliance_mobilization", "alliance_championship", "foundry", "canyon", "bear_trap"} and payload.status.value != "draft":
        raise ValueError("Create a draft and publish reviewed results through the editor")
    event_id = uuid.uuid4().hex
    with transaction(database_path) as database:
        group_status = _group_status(database, group_id)
        if group_status is None:
            raise LookupError("Group not found")
        if group_status != "active":
            raise ValueError("Cannot create an event in an archived group")
        alliance = database.execute(
            "SELECT status FROM alliances WHERE id = ? AND group_id = ?",
            (alliance_id, group_id),
        ).fetchone()
        if alliance is None:
            raise LookupError("Alliance not found in selected group")
        if alliance["status"] != "active":
            raise ValueError("Cannot create an event in an archived alliance")
        scope = resolve_alliance_scope(database, group_id)
        scope.require_event_owner(alliance_id)
        if payload.event_type.value == "bear_trap":
            if database.execute("SELECT 1 FROM events e JOIN alliances a ON a.id=e.alliance_id WHERE a.group_id=? AND e.event_type=\'bear_trap\' AND e.occurred_on=?", (group_id,payload.occurred_on.isoformat())).fetchone():
                raise ValueError("A Bear cycle already exists on this date; add traps to it instead")
        database.execute(
            """
            INSERT INTO events(id, alliance_id, event_type, occurred_on, status)
            VALUES (?, ?, ?, ?, ?)
            """,
            (event_id, alliance_id, payload.event_type.value, payload.occurred_on.isoformat(), payload.status.value),
        )
        if payload.event_type.value in {"alliance_mobilization", "alliance_championship"}:
            database.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES (?,?,?,?,?)",
                             (uuid.uuid4().hex,event_id,"main",payload.occurred_on.isoformat()+"T00:00:00+00:00",alliance_id))
        database.execute(
            """
            INSERT INTO audit_log(action, entity_type, entity_id, actor)
            VALUES ('created', 'event', ?,vzn_actor())
            """,
            (event_id,),
        )
    event = get_event(database_path, group_id, event_id)
    if event is None:
        raise RuntimeError("Event was not persisted")
    return event


def list_audit(database_path: str) -> list[dict[str, Any]]:
    with connection(database_path) as database:
        rows = database.execute(
            """SELECT id, action, entity_type, entity_id, actor, created_at
               FROM audit_log ORDER BY id DESC LIMIT 50"""
        ).fetchall()
    return [dict(row) for row in rows]
