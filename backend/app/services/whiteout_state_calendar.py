"""Normalize a complete, dated snapshot of the public state Events section."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
import re
import unicodedata
import uuid

from pydantic import BaseModel, ConfigDict, Field

from .calendar_catalog_ids import CATALOG_IDS
from .whiteout_calendar import parse_foundry_window


TYPE_ALIASES = {
    "foundry-battle": "foundry",
    "canyon-clash": "canyon",
    "alliance-championship": "alliance_championship",
    "alliance-showdown": "alliance_showdown",
    "alliance-mobilization": "alliance_mobilization",
    "state-transfer": "game:state-transfer-event",
    "flame-and-fangs": "game:flame-and-fang",
    "sunfire-castle": "castle_battle",
    "winter-siege": "winter_siege",
    "fortress-battles": "fortress_stronghold",
}
LOCAL_ONLY = {"bear", "bear-hunt", "bear-trap", "bear-hunting"}
SAME_DAY = re.compile(r"(?P<day>\d{1,2} [A-Za-z]{3}(?: \d{4})?) (?P<start>\d{2}:\d{2})\s+[–—-]\s+(?P<end>\d{2}:\d{2})")


class StateEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    when: str = Field(min_length=10, max_length=100)


class StateSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state_id: int = Field(strict=True, ge=1, le=99999)
    calendar_date: date
    event_count: int = Field(strict=True, ge=1, le=250)
    events: list[StateEvent] = Field(min_length=1, max_length=250)


@dataclass(frozen=True)
class StateWindow:
    event_type: str
    name: str
    starts_at: str
    ends_at: str


def normalize_snapshot(data: object, *, expected_state: int, expected_day: date) -> list[StateWindow]:
    snapshot = StateSnapshot.model_validate(data)
    if snapshot.state_id != expected_state:
        raise ValueError("Source state does not match the import target")
    if snapshot.calendar_date != expected_day:
        raise ValueError("Source calendar date does not match the collection day")
    if snapshot.event_count != len(snapshot.events):
        raise ValueError("Incomplete source Events section")
    windows: dict[tuple[str, str], StateWindow] = {}
    for raw in snapshot.events:
        name = " ".join(raw.name.split())
        if not name or any(unicodedata.category(char).startswith("C") for char in name):
            raise ValueError("Invalid source event name")
        key = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKC", name).casefold()).strip("-")
        if not key:
            raise ValueError("Unexpected source event language")
        if key in LOCAL_ONLY:
            continue
        catalog_type = f"game:{key}"
        event_type = TYPE_ALIASES.get(key, catalog_type if catalog_type in CATALOG_IDS else f"whiteout:{key}")
        display = " ".join(raw.when.split())
        if same_day := SAME_DAY.fullmatch(display):
            day, start, end = same_day.group("day", "start", "end")
            display = f"{day} {start} – {day} {end}"
        start_at, end_at = parse_foundry_window(display, snapshot.calendar_date.isoformat())
        window = StateWindow(event_type, name, start_at, end_at)
        identity = (event_type, start_at)
        if identity in windows and windows[identity] != window:
            raise ValueError("Conflicting windows for the same source event")
        windows[identity] = window
    if not windows:
        raise ValueError("No state events in source calendar")
    return sorted(windows.values(), key=lambda row: (row.starts_at, row.event_type))


def _require_target(db, group_id, state_id):
    from .calendar import require_group
    from .whiteout_calendar import primary_alliance

    require_group(db, group_id, True)
    if primary_alliance(db, group_id)["state_id"] != str(state_id):
        raise ValueError("Source state does not match the primary alliance")


def native_battle_candidates(db, group_id, state, event_type, start, end):
    return [r[0] for r in db.execute("""SELECT DISTINCT leg.cycle_id
        FROM calendar_occurrences leg JOIN calendar_occurrences voting ON voting.cycle_id=leg.cycle_id
        JOIN alliances a ON a.id=leg.alliance_id
        WHERE leg.group_id=? AND leg.state_id=? AND leg.event_type=?
          AND a.group_id=leg.group_id AND a.alliance_type='primary' AND a.status='active'
          AND voting.phase='Voting' AND substr(voting.starts_at,1,10)=?
          AND leg.phase IN ('Legion 1','Legion 2') AND leg.schedule_status='scheduled'
          AND substr(leg.starts_at,1,10) BETWEEN ? AND ?
          AND NOT EXISTS (SELECT 1 FROM whiteout_state_windows w WHERE w.cycle_id=leg.cycle_id)
        """, (group_id,state,event_type,start[:10],start[:10],
              (datetime.fromisoformat(end)-timedelta(minutes=1)).date().isoformat()))]


ROSTER_WORKSPACES = {"alliance_championship","alliance_mobilization"}


def native_occurrence_candidates(db, group_id, state, event_type, starts_at):
    return [r[0] for r in db.execute("""SELECT c.id FROM calendar_occurrences c
        JOIN alliances a ON a.id=c.alliance_id
        WHERE c.group_id=? AND c.state_id=? AND c.event_type=? AND c.scope='alliance'
          AND a.group_id=c.group_id AND a.alliance_type='primary' AND a.status='active'
          AND c.schedule_status='scheduled' AND substr(c.starts_at,1,10)=?
          AND NOT EXISTS (SELECT 1 FROM whiteout_state_workspaces w WHERE w.occurrence_id=c.id)""",
        (group_id,state,event_type,starts_at[:10]))]


def apply_state_snapshot(path, group_id, *, state_id, source_day, data, only_if_enabled=False):
    """Update an isolated overlay transactionally; never enable it implicitly."""
    from ..database import transaction

    rows = normalize_snapshot(data, expected_state=state_id, expected_day=source_day)
    state = str(state_id)
    day = source_day.isoformat()
    with transaction(path) as db:
        _require_target(db, group_id, state_id)
        old = db.execute("SELECT calendar_date,enabled FROM whiteout_state_feed WHERE group_id=? AND state_id=?",
                         (group_id, state)).fetchone()
        if only_if_enabled and (old is None or not old["enabled"]):
            return {"status": "disabled_or_missing"}
        if only_if_enabled and old["calendar_date"] >= day:
            return {"status": "current"}
        if old is not None and old["calendar_date"] > day:
            raise ValueError("Cannot replace a newer snapshot")
        db.execute("""INSERT INTO whiteout_state_feed(group_id,state_id,calendar_date) VALUES(?,?,?)
            ON CONFLICT(group_id,state_id) DO UPDATE SET calendar_date=excluded.calendar_date,
            refreshed_at=CURRENT_TIMESTAMP""", (group_id, state, day))
        previous = db.execute("SELECT * FROM whiteout_state_windows WHERE group_id=? AND state_id=?",
                              (group_id,state)).fetchall()
        exact = {(r["event_type"],r["starts_at"]):r for r in previous}
        reserved = {exact[(r.event_type,r.starts_at)]["id"] for r in rows if (r.event_type,r.starts_at) in exact}
        used = set()
        db.execute("UPDATE whiteout_state_windows SET active=0 WHERE group_id=? AND state_id=? AND active=1",
                   (group_id, state))
        for row in rows:
            match = exact.get((row.event_type,row.starts_at))
            if not match:
                candidates = [p for p in previous if p["active"] and p["event_type"] == row.event_type
                              and p["id"] not in reserved | used
                              and row.starts_at < p["ends_at"] and p["starts_at"] < row.ends_at
                              and abs(datetime.fromisoformat(p["starts_at"])-datetime.fromisoformat(row.starts_at))
                              <= timedelta(days=2)]
                if len(candidates)==1:
                    candidate = candidates[0]
                    if sum(r.event_type == row.event_type and r.starts_at < candidate["ends_at"]
                           and candidate["starts_at"] < r.ends_at for r in rows) == 1:
                        match = candidate
            if match:
                used.add(match["id"])
                changed = bool(match["cycle_id"] and (match["starts_at"],match["ends_at"]) != (row.starts_at,row.ends_at))
                db.execute("""UPDATE whiteout_state_windows
                    SET active=1,name=?,starts_at=?,ends_at=?,source_changed=MAX(source_changed,?) WHERE id=?""",
                    (row.name,row.starts_at,row.ends_at,int(changed),match["id"]))
            else:
                candidates = native_battle_candidates(db,group_id,state,row.event_type,row.starts_at,row.ends_at) if row.event_type in {"foundry","canyon"} else []
                identity = uuid.uuid4().hex
                db.execute("""INSERT INTO whiteout_state_windows
                    (id,group_id,state_id,event_type,name,starts_at,ends_at,cycle_id) VALUES(?,?,?,?,?,?,?,?)""",
                    (identity,group_id,state,row.event_type,row.name,row.starts_at,row.ends_at,
                     candidates[0] if len(candidates)==1 else None))
                if row.event_type in ROSTER_WORKSPACES:
                    occurrences = native_occurrence_candidates(db,group_id,state,row.event_type,row.starts_at)
                    if len(occurrences)==1:
                        db.execute("INSERT INTO whiteout_state_workspaces(window_id,occurrence_id) VALUES(?,?)",
                                   (identity,occurrences[0]))
    return {"calendar_date": day, "state_id": state, "windows": len(rows)}


def set_state_overlay(path, group_id, *, state_id, enabled):
    from ..database import transaction

    with transaction(path) as db:
        _require_target(db, group_id, state_id)
        changed = db.execute("UPDATE whiteout_state_feed SET enabled=? WHERE group_id=? AND state_id=?",
                             (int(enabled), group_id, str(state_id)))
        if not changed.rowcount:
            raise LookupError("No validated schedule available")


def state_overlay(db, group_id, state_id, *, start, end):
    feed = db.execute("""SELECT calendar_date,refreshed_at FROM whiteout_state_feed
        WHERE group_id=? AND state_id=? AND enabled=1""", (group_id,state_id)).fetchone()
    if not feed:
        return None, []
    rows = db.execute("""SELECT w.*, l.occurrence_id FROM whiteout_state_windows w
        LEFT JOIN whiteout_state_workspaces l ON l.window_id=w.id
        WHERE group_id=? AND state_id=? AND active=1 AND starts_at<? AND ends_at>?""",
        (group_id, state_id, end.isoformat()+"T00:00Z", start.isoformat()+"T00:00Z")).fetchall()
    return dict(feed), [dict(
        id=row["id"],group_id=group_id,series_id=None,cycle_id=row["cycle_id"],sequence=0,
        native_occurrence_id=row["occurrence_id"],
        event_type=row["event_type"],source_title=row["name"],scope="state",alliance_id=None,state_id=row["state_id"],
        starts_at=row["starts_at"],ends_at=row["ends_at"],precision="minute",phase="",
        confidence="confirmed",schedule_status="scheduled",source="whiteoutstats",revision=1,
        source_changed=bool(row["source_changed"])
    ) for row in rows]


def prepare_roster_workspace(path, group_id, window_id):
    from ..database import transaction
    from . import calendar
    from .whiteout_calendar import primary_alliance

    with transaction(path) as db:
        calendar.require_group(db,group_id,True)
        alliance = primary_alliance(db,group_id)
        row = db.execute("""SELECT w.* FROM whiteout_state_windows w JOIN whiteout_state_feed f USING(group_id,state_id)
            WHERE f.enabled=1 AND w.active=1 AND w.group_id=? AND w.state_id=? AND w.id=?""",
            (group_id,alliance["state_id"],window_id)).fetchone()
        if not row:
            raise LookupError("Imported state event not found")
        if row["event_type"] not in ROSTER_WORKSPACES:
            raise ValueError("This state event has no alliance roster workspace")
        old = db.execute("SELECT occurrence_id FROM whiteout_state_workspaces WHERE window_id=?",(window_id,)).fetchone()
        if old and old[0]:
            return {"occurrence_id":old[0]}
        candidates = native_occurrence_candidates(db,group_id,row["state_id"],row["event_type"],row["starts_at"])
        if len(candidates)>1:
            raise ValueError("Multiple existing schedules match; no officer records were changed")
        if candidates:
            occurrence_id = candidates[0]
        else:
            occurrence_id = uuid.uuid4().hex
            db.execute("""INSERT INTO calendar_occurrences
                (id,group_id,event_type,scope,alliance_id,state_id,starts_at,precision,confidence,source)
                VALUES (?,?,?,'alliance',?,?,?,'date','confirmed','manual')""",
                (occurrence_id,group_id,row["event_type"],alliance["id"],row["state_id"],row["starts_at"][:10]))
            calendar.audit(db,"whiteout_workspace_created",occurrence_id)
        db.execute("""INSERT INTO whiteout_state_workspaces(window_id,occurrence_id) VALUES(?,?)
            ON CONFLICT(window_id) DO UPDATE SET occurrence_id=excluded.occurrence_id""",(window_id,occurrence_id))
        return {"occurrence_id":occurrence_id}
