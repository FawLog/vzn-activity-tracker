"""Manual session editor. Explicit evidence, stable identity and atomic writes."""
from datetime import datetime, timezone
from typing import Literal
import uuid
import re
import json

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator
from ..database import connection, transaction
from .alliance_scope import managed_event_fids, managed_roster_condition, resolve_alliance_scope, event_home_sets, OUTSIDE_HOME

SESSION_KEYS = {
    "alliance_mobilization": {"main"},
    "alliance_championship": {"main"},
    "foundry": {"legion_1", "legion_2"},
    "canyon": {"legion_1", "legion_2"},
    "bear_trap": {"trap_1", "trap_2"},
}
METRICS = {
    "alliance_mobilization": {"points", "rank", "missions_completed", "missions_accepted"},
    "alliance_championship": {"registration_value"},
    "foundry": {"personal_points", "rank"},
    "canyon": {"personal_points", "rank"},
    "bear_trap": {"damage", "rank"},
}


class SessionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_key: str
    started_at: datetime
    host_alliance_id: str | None = Field(default=None, max_length=64)

    @field_validator("started_at")
    @classmethod
    def utc_time(cls, value):
        if value.tzinfo is None:
            raise ValueError("Timezone required")
        return value.astimezone(timezone.utc)


class PlayerRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fid: str = Field(min_length=1, max_length=32)
    nickname: str = Field(min_length=1, max_length=120)
    eligibility: Literal["confirmed", "unknown", "no_duty"] = "unknown"
    registration: Literal["registered", "not_registered", "excused", "unknown"] = "unknown"
    role: Literal["main", "substitute"] | None = None
    registered_by: Literal["player", "officer", "unknown"] | None = None
    attendance: Literal["confirmed_present", "confirmed_absent", "excused", "no_duty", "unknown"] = "unknown"
    metrics: dict[str, StrictInt] = Field(default_factory=dict, max_length=8)


class CanyonTeam(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rank: StrictInt = Field(ge=1,le=3)
    state: str = Field(pattern=r"^\d{1,6}$")
    legion: StrictInt = Field(ge=1,le=2)
    tag: str = Field(min_length=1,max_length=24)
    name: str = Field(min_length=1,max_length=120)
    score: StrictInt = Field(ge=0,le=9007199254740991)


class CanyonStat(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(min_length=1,max_length=80)
    value: str = Field(pattern=r"^[\d,.]+[KMBT]?$",max_length=32)
    mvp: str | None = Field(default=None,max_length=120)
    mvp_value: str | None = Field(default=None,pattern=r"^[\d,.]+[KMBT]?$",max_length=32)


class CanyonSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rank: StrictInt = Field(ge=1,le=3)
    legion: StrictInt = Field(ge=1,le=2)
    reported_at: datetime | None = None
    teams: list[CanyonTeam] = Field(min_length=3,max_length=3)
    stats: list[CanyonStat] = Field(default_factory=list,max_length=40)


class FoundryStat(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: Literal["Imperial Foundry Control Duration","Control Rewards","Gathering Rewards","Loot Rewards","KO Rewards","Sieges by Mercenaries"]
    value: str = Field(pattern=r"^(?:\d{1,3}:\d{2}:\d{2}|\d{1,16})$",max_length=16)
    mvp: str | None = Field(default=None,max_length=120)
    mvp_value: StrictInt | None = Field(default=None,ge=0,le=9007199254740991)


class FoundryReport(BaseModel):
    model_config = ConfigDict(extra="forbid")
    legion: StrictInt = Field(ge=1,le=2)
    own_tag: str = Field(min_length=1,max_length=24)
    own_name: str = Field(min_length=1,max_length=120)
    own_state: str = Field(pattern=r"^\d{1,6}$")
    reported_at: str | None = Field(default=None,pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$")
    ranking_size: StrictInt | None = Field(default=None,ge=1,le=40)
    stats: list[FoundryStat] = Field(default_factory=list,max_length=6)


class FoundryDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")
    canyon_summary: CanyonSummary | None = None
    foundry_report: FoundryReport | None = None
    main_count: StrictInt | None = Field(default=None, ge=0, le=30)
    substitute_count: StrictInt | None = Field(default=None, ge=0, le=10)
    outcome: Literal["victory", "defeat"] | None = None
    own_score: StrictInt | None = Field(default=None, ge=0, le=9007199254740991)
    opponent_score: StrictInt | None = Field(default=None, ge=0, le=9007199254740991)
    opponent_tag: str | None = Field(default=None, max_length=24)
    opponent_name: str | None = Field(default=None, max_length=120)
    opponent_state: str | None = Field(default=None, max_length=16, pattern=r"^\d+$")


FOUNDRY_FIELDS = ("main_count", "substitute_count", "outcome", "own_score", "opponent_score", "opponent_tag", "opponent_name", "opponent_state")


def foundry_details(db, session_id):
    row = db.execute("SELECT * FROM foundry_session_details WHERE session_id=?", (session_id,)).fetchone()
    return {**{k: row[k] for k in FOUNDRY_FIELDS}, **({"canyon_summary":json.loads(row["canyon_summary_json"])} if row["canyon_summary_json"] else {}), **({"foundry_report":json.loads(row["foundry_report_json"])} if row["foundry_report_json"] else {})} if row else {}


class SessionSave(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0)
    roster_complete: bool = False
    registration_complete: bool = False
    attendance_complete: bool = False
    results_complete: bool = False
    rows: list[PlayerRow] = Field(max_length=500)
    foundry_details: FoundryDetails | None = None


class SinglePublication(BaseModel):
    model_config = ConfigDict(extra="forbid")
    allow_downgrade: bool = False
    session_id: str = Field(min_length=1, max_length=64)
    revision: StrictInt = Field(ge=0)
    mode: Literal["partial", "complete"]
    rows: list[PlayerRow] = Field(min_length=1, max_length=500)
    roster: list[str] = Field(default_factory=list, max_length=500)
    expected_registered: StrictInt | None = Field(default=None, ge=0, le=500)


def _event(db, group_id, event_id, *, editable=False):
    event = db.execute("""
        SELECT e.*, a.status AS alliance_status, g.status AS group_status
        FROM events e JOIN alliances a ON a.id=e.alliance_id
        JOIN alliance_groups g ON g.id=a.group_id
        WHERE e.id=? AND a.group_id=?
    """, (event_id, group_id)).fetchone()
    if event is None:
        raise LookupError("Event not found in selected group")
    if editable and (event["status"] != "draft" or event["alliance_status"] != "active" or event["group_status"] != "active"):
        raise ValueError("Only active draft events can be edited")
    if editable and event["event_type"] not in SESSION_KEYS:
        raise ValueError("Event type not supported by manual editor")
    if editable:
        resolve_alliance_scope(db, group_id).require_event_owner(event["alliance_id"])
    return event


def _publication_baseline(db,event):
    """Previous publication is historical evidence, not a new attestation."""
    kind=event["event_type"]
    sessions=list(db.execute("SELECT * FROM event_sessions WHERE event_id=?",(event["id"],)))
    rows=list(db.execute("SELECT player_fid,roster_member FROM event_completion_roster WHERE event_id=?",(event["id"],)))
    roster=[r["player_fid"] for r in rows if r["roster_member"]]
    if kind in ("alliance_championship","alliance_mobilization"):
        flag="registration_complete" if kind=="alliance_championship" else "results_complete"
        complete=len(sessions)==1 and bool(sessions[0]["roster_complete"] and sessions[0][flag])
        if complete:
            roster=[r["player_fid"] for r in db.execute("SELECT player_fid FROM event_session_roster WHERE session_id=? AND eligibility IN ('confirmed','no_duty')",(sessions[0]["id"],))]
        expected=sum(1 for _ in db.execute("SELECT 1 FROM event_session_roster WHERE session_id=? AND registration='registered' AND eligibility<>'no_duty'",(sessions[0]["id"],))) if complete and kind=="alliance_championship" else None
    else:
        complete=bool(event["bear_cycle_complete"]) if kind=="bear_trap" else bool(roster)
        expected=None
    return {"mode":"complete" if complete else "partial","roster":sorted(roster),"expected_registered":expected}


def _previous_publication(db,event):
    if event["previous_publication_json"]:
        return json.loads(event["previous_publication_json"])
    # Drafts reopened before migration can still carry the old cycle snapshot.
    # Do not infer a complete review from a partial Bear participant snapshot.
    if event["status"]=="draft" and db.execute("SELECT 1 FROM event_completion_roster WHERE event_id=? AND roster_member=1",(event["id"],)).fetchone():
        return {**_publication_baseline(db,event),"mode":"complete"}
    if event["status"]=="draft" and event["event_type"] in ("alliance_championship","alliance_mobilization") and db.execute("SELECT 1 FROM audit_log WHERE entity_type='event' AND entity_id=? AND action='event_reopen'",(event["id"],)).fetchone():
        previous=_publication_baseline(db,event)
        if previous["mode"]=="complete":
            return previous
    return None


def _require_publication_mode(db,event,payload):
    previous=_previous_publication(db,event)
    if previous and previous["mode"]=="complete" and payload.mode=="partial" and not payload.allow_downgrade:
        raise ValueError("Previously complete publication: explicitly confirm the downgrade to partial results")
    if payload.allow_downgrade and payload.mode!="partial":
        raise ValueError("Downgrade confirmation is only valid for partial publication")
    if previous and previous["mode"]=="complete" and payload.mode=="partial":
        _audit(db,event["id"],"publication_downgraded")


def _audit(db, event_id, action):
    db.execute("INSERT INTO audit_log(action, entity_type, entity_id, actor) VALUES (?, 'event', ?,vzn_actor())", (action, event_id))



def _copy_rows(db, table, column, source, target):
    # All identifiers here come from internal table/column names and schema metadata.
    cols = [row["name"] for row in db.execute(f"PRAGMA table_info({table})")]
    projection = ",".join("?" if c == column else c for c in cols)
    db.execute(f"INSERT INTO {table} ({','.join(cols)}) SELECT {projection} FROM {table} WHERE {column}=?", (target, source))


def _event_revision(db, event):
    return [event["updated_at"], [[s["id"], s["revision"]] for s in db.execute(
        "SELECT id, revision FROM event_sessions WHERE event_id=? ORDER BY id", (event["id"],))]]


def _create_correction(db, event):
    if event["status"] != "published" or event["event_type"] not in SESSION_KEYS:
        raise ValueError("Only supported published events can be corrected")
    existing = db.execute("SELECT id FROM events WHERE correction_of=?", (event["id"],)).fetchone()
    if existing:
        return existing["id"]
    sessions = list(db.execute("SELECT * FROM event_sessions WHERE event_id=?", (event["id"],)))
    if not sessions:
        raise ValueError("This historical event has no editable sessions")
    draft_id = uuid.uuid4().hex
    baseline = event["previous_publication_json"] or json.dumps(_publication_baseline(db, event))
    db.execute("""
        INSERT INTO events (id,alliance_id,event_type,occurred_on,status,previous_publication_json,correction_of,correction_revision_json)
        VALUES (?,?,?,?,'draft',?,?,?)
    """, (draft_id,event["alliance_id"],event["event_type"],event["occurred_on"],baseline,event["id"],json.dumps(_event_revision(db,event))))
    for session in sessions:
        draft_session = uuid.uuid4().hex
        cols = list(session.keys())
        values = {**dict(session), "id":draft_session,"event_id":draft_id}
        db.execute(f"INSERT INTO event_sessions ({','.join(cols)}) VALUES ({','.join('?' for _ in cols)})",
                   tuple(values[c] for c in cols))
        for table in ("event_session_roster","event_session_metrics","foundry_session_details"):
            _copy_rows(db, table, "session_id", session["id"], draft_session)
    for table in ("event_completion_roster","event_completion_reviews"):
        _copy_rows(db, table, "event_id", event["id"], draft_id)
    _audit(db, event["id"], "event_correction_started")
    return draft_id


def _promote_correction(db, group_id, event_id):
    """Replace evidence and completion atomically while retaining the public record ID."""
    draft = _event(db, group_id, event_id)
    source_id = draft["correction_of"]
    if not source_id:
        return event_id
    source = _event(db, group_id, source_id)
    if source["status"]!="published" or _event_revision(db,source)!=json.loads(draft["correction_revision_json"]):
        raise ValueError("Published event changed; discard this correction and start again")
    old = {s["session_key"]:s for s in db.execute("SELECT * FROM event_sessions WHERE event_id=?", (source_id,))}
    new = {s["session_key"]:s for s in db.execute("SELECT * FROM event_sessions WHERE event_id=?", (event_id,))}
    for key, original in old.items():
        revised = new.get(key)
        linked = db.execute("SELECT 1 FROM calendar_event_links WHERE session_id=?", (original["id"],)).fetchone()
        if linked and (not revised or any(original[field]!=revised[field] for field in ("started_at","host_alliance_id"))):
            raise ValueError("Calendar-linked sessions cannot be removed or rescheduled in a correction")
        if not revised:
            db.execute("DELETE FROM event_sessions WHERE id=?", (original["id"],))
            continue
        columns = [c for c in revised.keys() if c not in ("id","event_id","session_key","revision")]
        sets = ",".join(c+"=?" for c in columns)
        db.execute(f"UPDATE event_sessions SET {sets},revision=revision+1 WHERE id=?",
                   tuple(revised[c] for c in columns)+(original["id"],))
        db.execute("DELETE FROM event_session_roster WHERE session_id=?", (original["id"],))
        db.execute("DELETE FROM foundry_session_details WHERE session_id=?", (original["id"],))
        for table in ("event_session_roster","event_session_metrics","foundry_session_details"):
            _copy_rows(db, table, "session_id", revised["id"], original["id"])
    for key in new.keys()-old.keys():
        db.execute("UPDATE event_sessions SET event_id=?,revision=revision+1 WHERE id=?", (source_id,new[key]["id"]))
    for table in ("event_completion_roster","event_completion_reviews"):
        db.execute(f"DELETE FROM {table} WHERE event_id=?", (source_id,))
        _copy_rows(db, table, "event_id", event_id, source_id)
    db.execute("UPDATE events SET bear_cycle_complete=?,previous_publication_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
               (draft["bear_cycle_complete"],draft["previous_publication_json"],source_id))
    db.execute("""UPDATE calendar_occurrences SET revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id IN (SELECT occurrence_id FROM calendar_event_links WHERE event_id=?)""",(source_id,))
    _audit(db, source_id, "event_correction_published")
    db.execute("DELETE FROM events WHERE id=?", (event_id,))
    return source_id


def historical_home_sets(db, group_id, occurred_on):
    return event_home_sets(db, group_id, occurred_on)


def historical_homes(db, group_id, occurred_on):
    return {fid: next(iter(ids)) for fid, ids in historical_home_sets(db, group_id, occurred_on).items() if len(ids) == 1}


def bear_plan(db, group_id, event):
    """Explicit calendar grouping only; unmaterialized forecasts are blockers."""
    from .calendar import missing_bear_forecasts
    slots = [dict(r) for r in db.execute("""SELECT c.id,c.entry_session_key AS key,c.alliance_id AS host_alliance_id,
        a.tag,c.starts_at,c.precision,c.confidence,c.schedule_status,c.revision,
        CASE WHEN l.event_id=? AND s.session_key=c.entry_session_key
        AND s.host_alliance_id=c.alliance_id AND c.precision='minute'
        AND substr(s.started_at,1,16)=substr(c.starts_at,1,16) THEN 1 ELSE 0 END AS linked
        FROM calendar_occurrences c JOIN alliances a ON a.id=c.alliance_id
        LEFT JOIN calendar_event_links l ON l.occurrence_id=c.id
        LEFT JOIN event_sessions linked ON linked.id=l.session_id
        LEFT JOIN event_sessions s ON s.event_id=? AND s.session_key=linked.session_key
        WHERE c.group_id=? AND c.event_type='bear_trap' AND c.entry_cycle_date=? AND c.entry_session_key IS NOT NULL
        ORDER BY c.starts_at,c.id""",(event["correction_of"] or event["id"],event["id"],group_id,event["occurred_on"]))]
    cancelled = {s["key"] for s in slots if s["schedule_status"]=="cancelled"}
    active = {s["key"] for s in slots if s["schedule_status"]=="scheduled"}
    actual = {s["session_key"] for s in db.execute("SELECT session_key FROM event_sessions WHERE event_id=?",(event["id"],))}
    forecasts = missing_bear_forecasts(db,group_id,event["occurred_on"])
    expected = ({"trap_1","trap_2"} | active | actual | set(forecasts)) - (cancelled-active)
    return {"slots":slots,"expected_keys":sorted(expected,key=lambda k:int(k.split("_")[1])),
            "missing_forecasts":forecasts,"revisions":{s["id"]:s["revision"] for s in slots}}


def _foundry_zero_attendance(registration, role, eligibility, attendance, points):
    if points == 0 and attendance not in ("excused", "no_duty"):
        if registration == "registered" and role and eligibility != "no_duty":
            return "confirmed_absent"
        if attendance == "confirmed_present":
            return "unknown"
    return attendance


def read(path, group_id, event_id, *, published_only=False):
    with connection(path) as db:
        db.execute("BEGIN")
        event = _event(db, group_id, event_id)
        if published_only and (event["status"] != "published" or not db.execute(
                "SELECT 1 FROM alliances WHERE id=? AND alliance_type='primary'",(event["alliance_id"],)).fetchone()):
            raise LookupError("Event not found in selected group")
        eligible = managed_event_fids(db,group_id,event) if published_only else None
        sessions = []
        for session in db.execute("SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_key", (event_id,)):
            item = {key: session[key] for key in ('id', 'session_key', 'started_at', 'revision', 'host_alliance_id')}
            item.update({key: bool(session[key]) for key in ('roster_complete', 'registration_complete', 'attendance_complete', 'results_complete')})
            rows = []
            for row in db.execute("SELECT * FROM event_session_roster WHERE session_id=? ORDER BY nickname COLLATE NOCASE, player_fid", (session["id"],)):
                if eligible is not None and row["player_fid"] not in eligible:
                    continue
                entry = dict(row)
                entry.pop("session_id")
                entry["fid"] = entry.pop("player_fid")
                entry["metrics"] = {m["metric_key"]: m["raw_value"] for m in db.execute("SELECT metric_key, raw_value FROM event_session_metrics WHERE session_id=? AND player_fid=?", (session["id"], entry["fid"]))}
                if event["event_type"] == "foundry" and event["status"] == "draft":
                    entry["attendance"] = _foundry_zero_attendance(entry["registration"], entry["role"], entry["eligibility"], entry["attendance"], entry["metrics"].get("personal_points"))
                rows.append(entry)
            item["rows"] = rows
            if event["event_type"] in ("foundry", "canyon"):
                item["foundry_details"] = foundry_details(db, session["id"])
            sessions.append(item)
        completion = [dict(r) for r in db.execute("SELECT player_fid AS fid,nickname,outcome,roster_member,home_alliance_id FROM event_completion_roster WHERE event_id=? ORDER BY nickname COLLATE NOCASE,player_fid",(event_id,))]
        if eligible is not None:
            completion = [row for row in completion if row["fid"] in eligible]
        result = {"event_id": event_id, "event_type": event["event_type"], "status": event["status"], "bear_cycle_complete": bool(event["bear_cycle_complete"]), "sessions": sessions, "completion": completion, "historical_homes": historical_homes(db, group_id, event["occurred_on"]) if not published_only and event["event_type"] in SESSION_KEYS else {}}
        if not published_only and event["status"]=="draft":
            previous=_previous_publication(db,event)
            if previous:
                result["previous_publication"]=previous
        if not published_only and event["status"]=="draft" and event["event_type"] in SESSION_KEYS:
            result["historical_conflicts"] = sorted(fid for fid,ids in historical_home_sets(db,group_id,event["occurred_on"]).items() if len(ids)>1)
            if event["event_type"]=="bear_trap":
                result["bear_plan"] = bear_plan(db,group_id,event)
        return result


def create_session(path, group_id, event_id, payload):
    with transaction(path) as db:
        event = _event(db, group_id, event_id, editable=True)
        if not (re.fullmatch(r"trap_(?:[1-9]|[12][0-9]|30)", payload.session_key) if event["event_type"] == "bear_trap" else payload.session_key in SESSION_KEYS[event["event_type"]]):
            raise ValueError("Invalid session for event type")
        if db.execute("SELECT 1 FROM event_sessions WHERE event_id=? AND session_key=?", (event_id, payload.session_key)).fetchone():
            raise ValueError("Session already exists")
        host = payload.host_alliance_id or event["alliance_id"]
        if event["event_type"] != "bear_trap" and host != event["alliance_id"]:
            raise ValueError("Only Bear Hunt supports cross-alliance sessions")
        if event["event_type"] == "bear_trap":
            resolve_alliance_scope(db, group_id).require_bear_host(host)
        elif not db.execute("SELECT 1 FROM alliances WHERE id=? AND group_id=? AND status='active'", (host,group_id)).fetchone():
            raise ValueError("Host alliance must be active in the selected group")
        db.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES (?,?,?,?,?)", (uuid.uuid4().hex, event_id, payload.session_key, payload.started_at.isoformat(),host))
        if event["event_type"] == "bear_trap":
            db.execute("UPDATE events SET bear_cycle_complete=0 WHERE id=?", (event_id,))
        _audit(db, event_id, "session_created")
    return read(path, group_id, event_id)


def _save_session(db, group_id, event_id, session_id, payload):
    event = _event(db, group_id, event_id, editable=True)
    session = db.execute("SELECT * FROM event_sessions WHERE id=? AND event_id=?", (session_id, event_id)).fetchone()
    if session is None:
        raise LookupError("Session not found")
    if session["revision"] != payload.revision:
        raise ValueError("Session changed; reload before saving")
    if not event["previous_publication_json"]:
        previous=_previous_publication(db,event)
        if previous:
            db.execute("UPDATE events SET previous_publication_json=? WHERE id=?",(json.dumps(previous),event_id))
    if payload.foundry_details is not None and event["event_type"] not in ("foundry", "canyon"):
        raise ValueError("Battle metadata is only supported for legion battles")
    if event["event_type"] in ("foundry", "canyon"):
        details = payload.foundry_details.model_dump(mode="json") if payload.foundry_details is not None else foundry_details(db, session_id)
        summary = details.get("canyon_summary")
        if summary:
            teams = sorted(summary["teams"],key=lambda t:t["rank"])
            if event["event_type"]!="canyon" or session["session_key"]!="legion_"+str(summary["legion"]) or [t["rank"] for t in teams]!=[1,2,3] or len({(t["state"],t["tag"],t["legion"]) for t in teams})!=3 or teams[summary["rank"]-1]["legion"]!=summary["legion"] or any(a["score"]<b["score"] for a,b in zip(teams,teams[1:])) or len({s["label"] for s in summary["stats"]})!=len(summary["stats"]):
                raise ValueError("Invalid Canyon team report or wrong legion")
            owner=db.execute("SELECT tag,state_id FROM alliances WHERE id=?",(event["alliance_id"],)).fetchone()
            own_team=teams[summary["rank"]-1]
            if own_team["tag"].casefold()!=owner["tag"].casefold() or own_team["state"]!=owner["state_id"]:
                raise ValueError("Canyon report belongs to a different alliance")
            if summary.get("reported_at") and str(summary["reported_at"])[:10]!=session["started_at"][:10]:
                raise ValueError("Canyon report date does not match the selected session")
        report = details.get("foundry_report")
        if report:
            owner=db.execute("SELECT tag,state_id FROM alliances WHERE id=?",(event["alliance_id"],)).fetchone()
            if event["event_type"]!="foundry" or session["session_key"]!="legion_"+str(report["legion"]) or report["own_tag"].casefold()!=owner["tag"].casefold() or report["own_state"]!=owner["state_id"]:
                raise ValueError("Foundry report belongs to a different alliance or legion")
            if report.get("reported_at"):
                try:
                    reported=datetime.fromisoformat(report["reported_at"])
                    started=datetime.fromisoformat(session["started_at"].replace("Z","+00:00"))
                except ValueError as error:
                    raise ValueError("Invalid Foundry report timestamp") from error
                # Mail may display device local time, not UTC. Allow midnight
                # rollover without interpreting the timestamp as session start.
                if abs((reported.date()-started.date()).days)>1:
                    raise ValueError("Foundry report date does not match the selected session")
            if len({s["label"] for s in report["stats"]})!=len(report["stats"]):
                raise ValueError("Duplicate Foundry tally statistic")
            for stat in report["stats"]:
                if stat["label"]=="Imperial Foundry Control Duration":
                    if not re.fullmatch(r"\d{1,3}:[0-5]\d:[0-5]\d",stat["value"]) or stat.get("mvp") or stat.get("mvp_value") is not None:
                        raise ValueError("Invalid Foundry control duration")
                elif not stat["value"].isdigit() or int(stat["value"])>9007199254740991 or (stat.get("mvp_value") is not None and stat["mvp_value"]>int(stat["value"])) or (stat.get("mvp") and stat.get("mvp_value") is None):
                    raise ValueError("Invalid Foundry tally statistic")
            tally={s["label"]:s["value"] for s in report["stats"]}
            parts=("Control Rewards","Gathering Rewards","Loot Rewards")
            if all(k in tally for k in parts) and details.get("own_score") is not None and sum(int(tally[k]) for k in parts)!=details["own_score"]:
                raise ValueError("Foundry tally conflicts with own team score")
        own, opponent, outcome = details.get("own_score"), details.get("opponent_score"), details.get("outcome")
        if own is not None and opponent is not None and outcome and ((outcome == "victory" and own <= opponent) or (outcome == "defeat" and own >= opponent)):
            raise ValueError("Battle outcome conflicts with recorded team scores")
        if payload.registration_complete:
            selected = [r for r in payload.rows if r.registration == "registered"]
            if any(not r.role for r in selected) or details.get("main_count") != sum(r.role == "main" for r in selected) or details.get("substitute_count") != sum(r.role == "substitute" for r in selected):
                raise ValueError("Reviewed registration counts must match the combatant and substitute mail")
    seen = set()
    for row in payload.rows:
        if row.fid in seen:
            raise ValueError("Duplicate player")
        seen.add(row.fid)
        if not db.execute("SELECT 1 FROM player_group_profiles WHERE player_fid=? AND group_id=?", (row.fid, group_id)).fetchone():
            raise ValueError("Player does not belong to selected group")
        if row.registered_by and row.registration != "registered":
            raise ValueError("Registration author requires registration")
        if row.role and (event["event_type"] not in {"foundry", "canyon"} or row.registration != "registered"):
            raise ValueError("Role requires battle registration")
        local_foundry_absence = event["event_type"] == "foundry" and row.registration == "registered" and row.role and row.eligibility != "no_duty"
        if row.attendance == "confirmed_absent" and not local_foundry_absence and (event["event_type"] == "foundry" or row.eligibility != "confirmed" or not payload.attendance_complete or not payload.roster_complete):
            raise ValueError("Absence requires confirmed eligibility and complete attendance evidence and roster")
        if row.registration == "not_registered" and (row.eligibility != "confirmed" or not payload.registration_complete or not payload.roster_complete):
            raise ValueError("Non-registration requires confirmed eligibility and complete registration evidence")
        if any(k not in METRICS[event["event_type"]] or v < 0 or v > 9007199254740991 or (k == "rank" and v == 0) for k,v in row.metrics.items()):
            raise ValueError("Invalid metric")
        if row.metrics.get("missions_completed", 0) > row.metrics.get("missions_accepted", 9007199254740991):
            raise ValueError("Completed missions exceed accepted missions")
        if event["event_type"] == "alliance_championship" and row.attendance != "unknown":
            raise ValueError("Championship records registration only")
        if event["event_type"] in ("foundry","canyon") and row.metrics.get("personal_points", 0) > 0 and (row.attendance in ("excused", "no_duty") or row.eligibility == "no_duty"):
            raise ValueError("Positive personal points conflict with a battle attendance exception")
        if row.attendance == "confirmed_absent" and any(row.metrics.get(k, 0) > 0 for k in ("damage", "personal_points")):
            raise ValueError("Positive battle result conflicts with absence")
    db.execute("DELETE FROM event_session_roster WHERE session_id=?", (session_id,))
    for row in payload.rows:
        stored_attendance = _foundry_zero_attendance(row.registration, row.role, row.eligibility, row.attendance, row.metrics.get("personal_points")) if event["event_type"] == "foundry" else row.attendance
        db.execute("""INSERT INTO event_session_roster(session_id,player_fid,nickname,eligibility,registration,role,registered_by,attendance)
            VALUES (?,?,?,?,?,?,?,?)""", (session_id,row.fid,row.nickname,row.eligibility,row.registration,row.role,row.registered_by,stored_attendance))
        db.executemany("INSERT INTO event_session_metrics(session_id,player_fid,metric_key,raw_value) VALUES (?,?,?,?)", [(session_id,row.fid,k,v) for k,v in row.metrics.items()])
    if event["event_type"] in ("foundry", "canyon") and payload.foundry_details is not None:
        db.execute("""INSERT INTO foundry_session_details(session_id,main_count,substitute_count,outcome,own_score,opponent_score,opponent_tag,opponent_name,opponent_state)
            VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET
            main_count=excluded.main_count,substitute_count=excluded.substitute_count,outcome=excluded.outcome,
            own_score=excluded.own_score,opponent_score=excluded.opponent_score,opponent_tag=excluded.opponent_tag,
            opponent_name=excluded.opponent_name,opponent_state=excluded.opponent_state""",
            (session_id, *(details.get(k) for k in FOUNDRY_FIELDS)))
        db.execute("UPDATE foundry_session_details SET canyon_summary_json=?,foundry_report_json=? WHERE session_id=?", (json.dumps(details["canyon_summary"],ensure_ascii=False) if details.get("canyon_summary") else None,json.dumps(details["foundry_report"],ensure_ascii=False) if details.get("foundry_report") else None,session_id))
    db.execute("""UPDATE event_sessions SET revision=revision+1,roster_complete=?,registration_complete=?,attendance_complete=?,results_complete=? WHERE id=?""", (payload.roster_complete,payload.registration_complete,payload.attendance_complete,payload.results_complete,session_id))
    _audit(db, event_id, "session_saved")


def save(path, group_id, event_id, session_id, payload):
    with transaction(path) as db:
        _save_session(db, group_id, event_id, session_id, payload)
    return read(path, group_id, event_id)


class CompletionReview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revisions: dict[str, StrictInt] = Field(max_length=30)
    roster: list[str] = Field(min_length=1, max_length=500)
    home_alliances: dict[str, str] = Field(default_factory=dict, max_length=500)
    excused: list[str] = Field(default_factory=list, max_length=500)
    no_duty: list[str] = Field(default_factory=list, max_length=500)
    expected_sessions: int = Field(ge=1, le=30)
    confirm_legion_evidence: bool = False


def require_planned_sessions(db, event, group_id):
    """Only explicit grouping establishes expected sessions; forecasts alone do not."""
    if event["event_type"]=="bear_trap":
        from .calendar import missing_bear_forecasts
        missing_forecasts=missing_bear_forecasts(db,group_id,event["occurred_on"])
        if missing_forecasts:
            raise ValueError("Resolve missing planned Bear forecasts before finalizing: "+", ".join(missing_forecasts))
    missing = db.execute("""
        SELECT c.entry_session_key FROM calendar_occurrences c
        LEFT JOIN calendar_event_links l ON l.occurrence_id=c.id AND l.event_id=?
        LEFT JOIN event_sessions linked ON linked.id=l.session_id AND linked.event_id=l.event_id
        LEFT JOIN event_sessions s ON s.event_id=? AND s.session_key=linked.session_key
        WHERE c.group_id=? AND c.event_type=? AND c.entry_cycle_date=?
          AND c.schedule_status='scheduled' AND (?='bear_trap' OR c.alliance_id=?)
          AND (s.id IS NULL OR s.session_key<>c.entry_session_key
               OR s.host_alliance_id<>c.alliance_id OR c.precision<>'minute'
               OR substr(s.started_at,1,16)<>substr(c.starts_at,1,16))
        ORDER BY c.entry_session_key
    """, (event["correction_of"] or event["id"],event["id"],group_id,event["event_type"],event["occurred_on"],
          event["event_type"],event["alliance_id"])).fetchall()
    if missing:
        raise ValueError("Record and link all planned cycle sessions before finalizing: "
                         + ", ".join(r["entry_session_key"] for r in missing))


def finalize_attendance(db, event, group_id, review, empty_rankings=()):
    kind = event["event_type"]
    if kind not in {"bear_trap", "foundry", "canyon"}:
        raise ValueError("Event does not support automatic attendance")
    eid = event["id"]
    sessions = db.execute("SELECT * FROM event_sessions WHERE event_id=?", (eid,)).fetchall()
    if len(sessions) != review.expected_sessions or (kind != "bear_trap" and {s["session_key"] for s in sessions} != {"legion_1","legion_2"}):
        raise ValueError("All expected traps or both legions must be recorded")
    if review.revisions != {s["id"]: s["revision"] for s in sessions}:
        raise ValueError("Sessions changed; reload final review")
    roster, excused, no_duty = set(review.roster), set(review.excused), set(review.no_duty)
    if len(roster)!=len(review.roster) or excused & no_duty or not (excused | no_duty) <= roster:
        raise ValueError("Invalid roster or exceptions")
    profiles = {r["player_fid"]: r for r in db.execute("""
        SELECT p.player_fid, (SELECT n.nickname FROM player_nickname_observations n
          WHERE n.player_fid=p.player_fid AND n.group_id=p.group_id
          ORDER BY n.observed_at DESC,n.id DESC LIMIT 1) AS nickname
        FROM player_group_profiles p WHERE p.group_id=?
    """, (group_id,))}
    if not roster <= profiles.keys():
        raise ValueError("Roster contains a player outside this group")
    if review.confirm_legion_evidence and kind not in ("foundry", "canyon"):
        raise ValueError("Legion evidence confirmation is only supported for legion battles")
    if kind in ("foundry","canyon") and not review.confirm_legion_evidence and any(not s["registration_complete"] or not s["results_complete"] for s in sessions):
        raise ValueError("Confirm complete registration and personal results for both legions")
    if kind in ("foundry", "canyon"):
        for s in sessions:
            details = foundry_details(db, s["id"])
            size=(details.get("foundry_report") or {}).get("ranking_size")
            if size:
                ranks=[r["raw_value"] for r in db.execute("""SELECT r.raw_value FROM event_session_metrics r
                    JOIN event_session_metrics p ON p.session_id=r.session_id AND p.player_fid=r.player_fid AND p.metric_key='personal_points'
                    WHERE r.session_id=? AND r.metric_key='rank'""",(s["id"],))]
                if sorted(ranks)!=list(range(1,size+1)):
                    raise ValueError("Resolve missing or duplicate positions in the reviewed Foundry ranking: "+s["session_key"])
            selected = db.execute("SELECT role, COUNT(*) AS n FROM event_session_roster WHERE session_id=? AND registration='registered' GROUP BY role", (s["id"],)).fetchall()
            by_role = {r["role"]: r["n"] for r in selected}
            if None in by_role or details.get("main_count") != by_role.get("main", 0) or details.get("substitute_count") != by_role.get("substitute", 0):
                raise ValueError("Reconfirm registration mail counts before finalizing: " + s["session_key"])
            if review.confirm_legion_evidence:
                scored = db.execute("SELECT 1 FROM event_session_metrics WHERE session_id=? AND metric_key='personal_points' LIMIT 1", (s["id"],)).fetchone()
                if not scored and not s["results_complete"] and s["id"] not in empty_rankings:
                    raise ValueError("Import personal results or explicitly verify an empty ranking: " + s["session_key"])
                rank_only = db.execute("""SELECT 1 FROM event_session_metrics r WHERE r.session_id=? AND r.metric_key='rank' AND NOT EXISTS (SELECT 1 FROM event_session_metrics p WHERE p.session_id=r.session_id AND p.player_fid=r.player_fid AND p.metric_key='personal_points') LIMIT 1""", (s["id"],)).fetchone()
                if rank_only:
                    raise ValueError("Resolve ranking rows with missing points: " + s["session_key"])
    present = set()
    for s in sessions:
        for r in db.execute("""SELECT r.*, EXISTS(SELECT 1 FROM event_session_metrics m
            WHERE m.session_id=r.session_id AND m.player_fid=r.player_fid
            AND m.metric_key IN ('damage','personal_points') AND m.raw_value>0) AS scored
            FROM event_session_roster r WHERE r.session_id=?""", (s["id"],)):
            if kind in ("foundry","canyon"):
                fid = r["player_fid"]
                score = db.execute("SELECT raw_value FROM event_session_metrics WHERE session_id=? AND player_fid=? AND metric_key='personal_points'", (s["id"], fid)).fetchone()
                if r["registration"] == "registered":
                    if not r["role"]:
                        raise ValueError("Review main/substitute role for all selected players")
                    if fid not in roster and not (score and score["raw_value"] > 0):
                        raise ValueError("Include selected players in the reviewed event roster or review their eligibility")
                    # Complete ranking attestation establishes no-show for unlisted selected players; do not fabricate a zero metric.
                elif score is not None:
                    raise ValueError("Reconcile personal results with the selected registration roster")
                if score is not None and score["raw_value"] > 0:
                    present.add(fid)
            elif r["attendance"] == "confirmed_present" or r["scored"]:
                present.add(r["player_fid"])
    if present & (excused | no_duty):
        raise ValueError("A participating player cannot be excused or ineligible")
    homes = {}
    primary = resolve_alliance_scope(db, group_id).require_event_owner(event["alliance_id"])
    historical = historical_homes(db, group_id, event["occurred_on"])
    if any(historical.get(fid) is not None and historical[fid] != primary for fid in roster):
        raise ValueError("The reviewed event roster may contain only primary alliance members")
    if kind == "bear_trap":
        valid_homes = {r["id"] for r in db.execute("SELECT id FROM alliances WHERE group_id=?", (group_id,))}
        if not set(review.home_alliances) <= (roster | present) or not set(review.home_alliances.values()) <= valid_homes:
            raise ValueError("Invalid reviewed home alliance")
        for fid in roster | present:
            known = historical.get(fid)
            reviewed = review.home_alliances.get(fid)
            if known and reviewed and known != reviewed:
                raise ValueError("Reviewed home conflicts with historical membership")
            home = known or reviewed
            if fid in roster and home != primary:
                raise ValueError("Confirm primary home alliance for every eligible Bear player")
            homes[fid] = None if home == OUTSIDE_HOME else home
    # One explicit officer attestation; evidence flags and publication commit together.
    if review.confirm_legion_evidence:
        db.execute("""UPDATE event_sessions SET registration_complete=1,results_complete=1,revision=revision+1
            WHERE event_id=? AND (registration_complete=0 OR results_complete=0)""", (eid,))
    db.execute("DELETE FROM event_completion_roster WHERE event_id=?", (eid,))
    for fid in sorted(roster | present):
        outcome = "positive" if fid in present else "no_duty" if fid in no_duty else "excused" if fid in excused else "negative"
        home=homes.get(fid) if kind == "bear_trap" else primary if fid in roster else historical.get(fid)
        db.execute("INSERT INTO event_completion_roster(event_id,player_fid,nickname,outcome,home_alliance_id,roster_member) VALUES (?,?,?,?,?,?)",
                   (eid,fid,profiles[fid]["nickname"] or fid,outcome,None if home==OUTSIDE_HOME else home,int(fid in roster)))
    db.execute("INSERT INTO event_completion_reviews(event_id) VALUES (?) ON CONFLICT(event_id) DO UPDATE SET completed_at=CURRENT_TIMESTAMP", (eid,))
    _audit(db,eid,"attendance_finalized")


def _publish_event(db, group_id, event_id, completion=None, *, empty_rankings=(), allow_empty_sessions=False):
    event = _event(db, group_id, event_id, editable=True)
    sessions = db.execute("SELECT id FROM event_sessions WHERE event_id=?", (event_id,)).fetchall()
    if not sessions or (not allow_empty_sessions and any(not db.execute("SELECT 1 FROM event_session_roster WHERE session_id=?", (s["id"],)).fetchone() for s in sessions)):
        raise ValueError("Every session needs reviewed player records before publication")
    if event["event_type"] == "foundry" and completion is None:
        scored = db.execute("SELECT 1 FROM event_session_metrics m JOIN event_sessions s ON s.id=m.session_id WHERE s.event_id=? AND m.metric_key='personal_points' LIMIT 1", (event_id,)).fetchone()
        outcome = db.execute("SELECT 1 FROM foundry_session_details f JOIN event_sessions s ON s.id=f.session_id WHERE s.event_id=? AND f.outcome IS NOT NULL LIMIT 1", (event_id,)).fetchone()
        if not scored and not outcome:
            raise ValueError("Registration alone must remain a draft; import battle results before publishing")
    if event["event_type"] == "canyon" and completion is None:
        evidence = db.execute("""SELECT 1 FROM event_sessions s WHERE s.event_id=? AND (s.attendance_complete=1 OR EXISTS (SELECT 1 FROM event_session_roster r WHERE r.session_id=s.id AND r.attendance=\'confirmed_present\') OR EXISTS (SELECT 1 FROM event_session_metrics m WHERE m.session_id=s.id AND m.metric_key=\'personal_points\' AND m.raw_value>0)) LIMIT 1""", (event_id,)).fetchone()
        if not evidence:
            raise ValueError("Registration alone must remain a draft; review actual battle attendance before publishing")
    if completion is not None:
        require_planned_sessions(db,event,group_id)
        finalize_attendance(db,event,group_id,completion,empty_rankings)
    else:
        db.execute("DELETE FROM event_completion_roster WHERE event_id=?", (event_id,))
        db.execute("DELETE FROM event_completion_reviews WHERE event_id=?", (event_id,))
    db.execute("UPDATE events SET status='published',bear_cycle_complete=?,previous_publication_json=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?", (int(completion is not None and event["event_type"] == "bear_trap"), event_id))
    _audit(db, event_id, "published")


def publish(path, group_id, event_id, bear_cycle_complete=False, completion=None):
    # Retain the old route only as a fail-closed compatibility response.
    with connection(path) as db:
        _event(db,group_id,event_id,editable=True)
    raise ValueError("Legacy publication retired; reload the editor and use the event-specific publication endpoint")


class LegionPublication(BaseModel):
    model_config = ConfigDict(extra="forbid")
    automatic: bool = False
    allow_downgrade: bool = False
    mode: Literal["partial","complete"]
    revisions: dict[str, StrictInt] = Field(min_length=1,max_length=2)
    roster: list[str] = Field(default_factory=list,max_length=500)
    excused: list[str] = Field(default_factory=list,max_length=500)
    no_duty: list[str] = Field(default_factory=list,max_length=500)
    empty_rankings: list[str] = Field(default_factory=list,max_length=2)


def publish_legions(path,group_id,event_id,payload: LegionPublication):
    """One explicit cycle review, checked against both saved session revisions."""
    with transaction(path) as db:
        event = _event(db,group_id,event_id,editable=True)
        if event["event_type"] not in ("foundry","canyon"):
            raise ValueError("This publication mode only supports Foundry and Canyon")
        _require_publication_mode(db,event,payload)
        sessions = list(db.execute("SELECT * FROM event_sessions WHERE event_id=?",(event_id,)))
        if not sessions or payload.revisions!={s["id"]:s["revision"] for s in sessions}:
            raise ValueError("Sessions changed; reload battle review")
        if event["event_type"] == "foundry":
            # Normalize legacy draft rows in this publication transaction only.
            db.execute("""UPDATE event_session_roster AS r SET attendance=CASE
                WHEN r.registration='registered' AND r.role IS NOT NULL AND r.eligibility<>'no_duty'
                THEN 'confirmed_absent' ELSE 'unknown' END
                WHERE r.session_id IN (SELECT id FROM event_sessions WHERE event_id=?)
                AND r.attendance IN ('unknown','confirmed_present')
                AND EXISTS (SELECT 1 FROM event_session_metrics m WHERE m.session_id=r.session_id
                    AND m.player_fid=r.player_fid AND m.metric_key='personal_points' AND m.raw_value=0)""",(event_id,))
        # A player can be selected for only one legion. Retain historical
        # records unchanged but require reconciliation before a new publication.
        if db.execute("""SELECT r.player_fid FROM event_session_roster r
            JOIN event_sessions s ON s.id=r.session_id
            LEFT JOIN event_session_metrics m ON m.session_id=s.id AND m.player_fid=r.player_fid AND m.metric_key='personal_points'
            WHERE s.event_id=? AND (r.registration='registered' OR r.attendance='confirmed_present' OR m.raw_value>0)
            GROUP BY r.player_fid HAVING COUNT(DISTINCT r.session_id)>1 LIMIT 1""",(event_id,)).fetchone():
            raise ValueError("A player is assigned to or recorded in both legions; reconcile the conflicting records before publishing")
        # Drafts may hold incomplete OCR evidence. Neither publication mode
        # may assert battle results for a player missing from that legion's
        # saved registration list (explicit zero is still a ranking record).
        missing_registration = db.execute("""SELECT s.session_key,r.player_fid,r.nickname
            FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
            LEFT JOIN event_session_metrics m ON m.session_id=s.id AND m.player_fid=r.player_fid AND m.metric_key='personal_points'
            WHERE s.event_id=? AND r.registration<>'registered'
              AND (m.raw_value IS NOT NULL OR r.attendance='confirmed_present')
            ORDER BY s.session_key,r.nickname,r.player_fid""",(event_id,)).fetchall()
        if missing_registration:
            names = "; ".join(f"{r['session_key']}: {r['nickname']} (FID {r['player_fid']})" for r in missing_registration)
            raise ValueError("Battle results without registration: "+names+". Check the original registration list and reconcile before publishing")
        if payload.mode=="partial":
            if payload.roster or payload.excused or payload.no_duty or payload.empty_rankings:
                raise ValueError("Partial publication cannot attest a full roster or empty ranking")
            # Preserve previously reviewed per-legion evidence, but do not
            # create a cycle completion or promote incomplete lists.
            _publish_event(db,group_id,event_id,allow_empty_sessions=True)
        else:
            if len(sessions)!=2 or {s["session_key"] for s in sessions}!={"legion_1","legion_2"}:
                raise ValueError("Record both legions before complete publication")
            if not payload.roster:
                raise ValueError("Review a nonempty event-date roster")
            home_sets=historical_home_sets(db,group_id,event["occurred_on"])
            if any(home_sets.get(fid,set()) not in (set(),{None},{event["alliance_id"]}) for fid in payload.roster):
                raise ValueError("Reviewed roster conflicts with historical primary membership")
            if db.execute("""SELECT 1 FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
                LEFT JOIN event_session_metrics m ON m.session_id=s.id AND m.player_fid=r.player_fid AND m.metric_key='personal_points'
                WHERE s.event_id=? AND r.attendance='confirmed_present' AND COALESCE(m.raw_value,0)<=0 LIMIT 1""",(event_id,)).fetchone():
                raise ValueError("Reconcile recorded presence with positive personal points before finalizing")
            for session in sessions:
                ranks=[r["raw_value"] for r in db.execute("SELECT raw_value FROM event_session_metrics WHERE session_id=? AND metric_key='rank'",(session["id"],))]
                if any(rank<1 or rank>40 for rank in ranks) or len(ranks)!=len(set(ranks)):
                    raise ValueError("Resolve invalid or duplicate personal ranking positions: "+session["session_key"])
            if payload.automatic:
                # A nonempty, resolved registration list is the source of
                # missing counts. Independent counts are never overwritten.
                for session in sessions:
                    sid=session["id"]
                    details=foundry_details(db,sid)
                    selected=list(db.execute("SELECT role FROM event_session_roster WHERE session_id=? AND registration='registered'",(sid,)))
                    if selected and all(r["role"] in ("main","substitute") for r in selected):
                        main=sum(r["role"]=="main" for r in selected)
                        sub=sum(r["role"]=="substitute" for r in selected)
                        if main>30 or sub>10:
                            raise ValueError("Invalid registration counts")
                        if details.get("main_count") is None or details.get("substitute_count") is None:
                            db.execute("""INSERT INTO foundry_session_details(session_id,main_count,substitute_count)
                                VALUES (?,?,?) ON CONFLICT(session_id) DO UPDATE SET
                                main_count=COALESCE(foundry_session_details.main_count,excluded.main_count),
                                substitute_count=COALESCE(foundry_session_details.substitute_count,excluded.substitute_count)""",(sid,main,sub))
            empty=set(payload.empty_rankings)
            if len(empty)!=len(payload.empty_rankings) or not empty<=payload.revisions.keys():
                raise ValueError("Invalid empty ranking confirmation")
            for sid in empty:
                if db.execute("SELECT 1 FROM event_session_metrics WHERE session_id=? AND metric_key IN ('personal_points','rank') LIMIT 1",(sid,)).fetchone():
                    raise ValueError("An explicitly empty ranking cannot contain recorded scores or ranks")
                if db.execute("SELECT 1 FROM event_session_roster WHERE session_id=? AND attendance='confirmed_present' LIMIT 1",(sid,)).fetchone():
                    raise ValueError("An explicitly empty ranking conflicts with recorded presence")
            review=CompletionReview(revisions=payload.revisions,roster=payload.roster,
                excused=payload.excused,no_duty=payload.no_duty,expected_sessions=2,confirm_legion_evidence=True)
            _publish_event(db,group_id,event_id,completion=review,empty_rankings=empty)
        event_id = _promote_correction(db, group_id, event_id)
    return read(path,group_id,event_id)


def publish_single(path, group_id, event_id, payload: SinglePublication):
    """Save and publish a single-session event atomically after explicit review."""
    with transaction(path) as db:
        event = _event(db, group_id, event_id, editable=True)
        kind = event["event_type"]
        if kind not in ("alliance_championship", "alliance_mobilization"):
            raise ValueError("This publication mode only supports Championship and Mobilization")
        _require_publication_mode(db,event,payload)
        sessions = db.execute("SELECT id,session_key,revision FROM event_sessions WHERE event_id=?", (event_id,)).fetchall()
        if len(sessions) != 1 or sessions[0]["id"] != payload.session_id or sessions[0]["session_key"] != "main":
            raise ValueError("Select the main session of this event")
        if sessions[0]["revision"] != payload.revision:
            raise ValueError("Session changed; reload before publishing")
        rows = {r.fid: r for r in payload.rows}
        if len(rows) != len(payload.rows):
            raise ValueError("Duplicate player")
        complete = payload.mode == "complete"
        roster = set(payload.roster)
        if not complete and (roster or payload.expected_registered is not None):
            raise ValueError("Partial publication must not attest a complete roster")
        if complete:
            if not roster or len(roster) != len(payload.roster) or not roster <= rows.keys():
                raise ValueError("Review a nonempty event-date roster")
            # Do not silently let known auxiliary membership enter a reviewed
            # primary roster. Unknown history requires the officer's attestation.
            conflicts = {r["player_fid"] for r in db.execute("""SELECT player_fid FROM player_primary_alliance_history
                WHERE group_id=? AND alliance_id IS NOT NULL AND alliance_id<>?
                AND substr(effective_observed_at,1,10)<?
                AND (ended_observed_at IS NULL OR substr(ended_observed_at,1,10)>?)""",
                (group_id,event["alliance_id"],event["occurred_on"],event["occurred_on"]))}
            historical_sets=historical_home_sets(db,group_id,event["occurred_on"])
            if roster & conflicts or any(historical_sets.get(fid,set()) not in (set(),{None},{event["alliance_id"]}) for fid in roster):
                raise ValueError("Reviewed roster conflicts with historical primary membership")
            condition, args = managed_roster_condition("tracked", event["alliance_id"])
            tracked = {r["player_fid"] for r in db.execute(
                f"SELECT player_fid FROM player_group_profiles pgp WHERE group_id=? AND {condition}",
                (group_id,*args))}
            if not roster <= tracked:
                raise ValueError("Resolve untracked technical players before confirming a complete primary roster")
        if kind == "alliance_championship":
            registered = {r.fid for r in rows.values() if r.registration == "registered" and r.eligibility != "no_duty"}
            if complete and (payload.expected_registered != len(registered) or not registered <= roster):
                raise ValueError("Game registration count must match reviewed registered players in the event roster")
            if not complete and not registered and not any(r.registration == "excused" or r.eligibility == "no_duty" for r in rows.values()):
                raise ValueError("Record registration evidence before publishing")
        else:
            if payload.expected_registered is not None:
                raise ValueError("Registration count is only supported for Championship")
            scored = {r.fid for r in rows.values() if "points" in r.metrics}
            eligible = {f for f in roster if rows[f].eligibility != "no_duty"}
            if not scored:
                raise ValueError("Record actual scores before publishing")
            if complete and (not eligible <= scored or not scored <= roster):
                raise ValueError("Complete results require recorded points for each eligible player and all scored players in the reviewed roster")
        normalized = []
        for row in payload.rows:
            eligible = complete and row.fid in roster
            patch = {"eligibility": "no_duty" if row.eligibility == "no_duty" else "confirmed" if eligible else "unknown"}
            if kind == "alliance_championship":
                reg = ("excused" if row.eligibility == "no_duty" or row.registration == "excused"
                       else "registered" if row.registration == "registered"
                       else "not_registered" if eligible else "unknown")
                patch["registration"] = reg
                if reg != "registered":
                    patch.update(role=None, registered_by=None)
            normalized.append(row.model_copy(update=patch))
        _save_session(db, group_id, event_id, payload.session_id, SessionSave(
            revision=payload.revision, rows=normalized, roster_complete=complete,
            registration_complete=complete and kind == "alliance_championship",
            results_complete=complete and kind == "alliance_mobilization"))
        _publish_event(db, group_id, event_id)
        db.execute("UPDATE events SET previous_publication_json=? WHERE id=?", (json.dumps({"mode":payload.mode,"roster":sorted(roster),"expected_registered":payload.expected_registered}),event_id))
        event_id = _promote_correction(db, group_id, event_id)
    return read(path, group_id, event_id)


class BearPublication(BaseModel):
    model_config = ConfigDict(extra="forbid")
    automatic: bool = False
    allow_downgrade: bool = False
    mode: Literal["partial","complete"]
    revisions: dict[str, StrictInt] = Field(min_length=1,max_length=30)
    plan_revisions: dict[str, StrictInt] = Field(default_factory=dict,max_length=100)
    expected_keys: list[str] = Field(default_factory=list,max_length=30)
    roster: list[str] = Field(default_factory=list,max_length=500)
    home_alliances: dict[str,str] = Field(default_factory=dict,max_length=500)
    excused: list[str] = Field(default_factory=list,max_length=500)
    no_duty: list[str] = Field(default_factory=list,max_length=500)


def publish_bear(path,group_id,event_id,payload: BearPublication):
    """A positive-only review for partial cycles; absences require full evidence."""
    with transaction(path) as db:
        event = _event(db,group_id,event_id,editable=True)
        if event["event_type"]!="bear_trap":
            raise ValueError("This publication mode only supports Bear Trap")
        _require_publication_mode(db,event,payload)
        sessions = list(db.execute("SELECT * FROM event_sessions WHERE event_id=?",(event_id,)))
        if not sessions or payload.revisions!={s["id"]:s["revision"] for s in sessions}:
            raise ValueError("Sessions changed; reload cycle review")
        plan = bear_plan(db,group_id,event)
        if payload.plan_revisions!=plan["revisions"]:
            raise ValueError("Calendar changed; reload cycle review")
        present = {}
        for r in db.execute("""SELECT r.*,m.raw_value AS damage FROM event_session_roster r
            JOIN event_sessions s ON s.id=r.session_id LEFT JOIN event_session_metrics m
            ON m.session_id=s.id AND m.player_fid=r.player_fid AND m.metric_key='damage'
            WHERE s.event_id=?""",(event_id,)):
            if r["attendance"]=="confirmed_present" or (r["damage"] or 0)>0:
                if r["eligibility"]=="no_duty" or r["attendance"] in ("excused","no_duty","confirmed_absent"):
                    raise ValueError("Positive trap evidence conflicts with a recorded exception: "+r["player_fid"])
                present[r["player_fid"]]=r["nickname"]
        if not present:
            raise ValueError("Record actual participants before publication")
        complete = payload.mode=="complete"
        roster=set(payload.roster)
        if not complete and (roster or payload.excused or payload.no_duty or payload.expected_keys):
            raise ValueError("Partial publication cannot attest absences or a complete roster")
        known = historical_home_sets(db,group_id,event["occurred_on"])
        valid_homes={r["id"] for r in db.execute("SELECT id FROM alliances WHERE group_id=?",(group_id,))}
        if not set(payload.home_alliances)<=set(present)|roster or not set(payload.home_alliances.values())<=valid_homes:
            raise ValueError("Invalid reviewed home alliance")
        homes={}
        for fid in set(present)|roster:
            history=known.get(fid,set())
            reviewed=payload.home_alliances.get(fid)
            if reviewed and history not in (set(),{None},{reviewed}):
                raise ValueError("Reviewed home conflicts with historical membership: "+fid)
            homes[fid]=next(iter(history)) if len(history)==1 and None not in history else reviewed if history in (set(),{None}) else None
        if complete:
            actual={s["session_key"] for s in sessions}
            expected=set(payload.expected_keys)
            if len(expected)!=len(payload.expected_keys) or expected!=actual or not set(plan["expected_keys"])<=expected:
                raise ValueError("Record every expected trap; original traps require explicit calendar cancellation if omitted")
            if plan["missing_forecasts"] or any(s["schedule_status"]=="scheduled" and (not s["linked"] or s["confidence"]!="confirmed") for s in plan["slots"]):
                raise ValueError("Resolve missing or unconfirmed planned traps in Calendar")
            if any(s["schedule_status"]=="cancelled" and s["key"] in actual for s in plan["slots"]):
                raise ValueError("Recorded session conflicts with a cancelled planned trap")
            if any(not db.execute("""SELECT 1 FROM event_session_roster r LEFT JOIN event_session_metrics m
                ON m.session_id=r.session_id AND m.player_fid=r.player_fid AND m.metric_key='damage'
                WHERE r.session_id=? AND (r.attendance='confirmed_present' OR m.raw_value>0)""",(s["id"],)).fetchone() for s in sessions):
                raise ValueError("Every expected trap needs actual participant evidence")
            # Trap attendance is evidence, not proof of home membership. A
            # recorded guest or unresolved attendee need not be classified to
            # finalize a verified primary roster. Neither enters its outcomes.
            if any(homes[fid]!=event["alliance_id"] for fid in roster):
                raise ValueError("Confirm primary home for every reviewed roster member")
            review=CompletionReview(revisions=payload.revisions,roster=payload.roster,
                home_alliances={f:h for f,h in homes.items() if h in valid_homes},excused=payload.excused,
                no_duty=payload.no_duty,expected_sessions=len(expected))
            _publish_event(db,group_id,event_id,completion=review)
        else:
            # Persist reviewed identities using the existing completion snapshot,
            # but keep bear_cycle_complete false. No negative or roster claim.
            db.execute("DELETE FROM event_completion_roster WHERE event_id=?",(event_id,))
            for fid,nickname in sorted(present.items()):
                db.execute("""INSERT INTO event_completion_roster
                    (event_id,player_fid,nickname,outcome,home_alliance_id,roster_member)
                    VALUES (?,?,?,'positive',?,0)""",(event_id,fid,nickname,None if homes[fid]==OUTSIDE_HOME else homes[fid]))
            db.execute("INSERT INTO event_completion_reviews(event_id) VALUES (?) ON CONFLICT(event_id) DO UPDATE SET completed_at=CURRENT_TIMESTAMP",(event_id,))
            db.execute("UPDATE events SET status='published',bear_cycle_complete=0,previous_publication_json=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",(event_id,))
            _audit(db,event_id,"bear_partial_review_published")
        event_id = _promote_correction(db, group_id, event_id)
    return read(path,group_id,event_id)


def check_ocr_scope(path, group_id, event_id, session_id):
    with connection(path) as db:
        _event(db, group_id, event_id, editable=True)
        if not db.execute("SELECT 1 FROM event_sessions WHERE id=? AND event_id=?", (session_id, event_id)).fetchone():
            raise LookupError("Session not found")


def manage_event(path, group_id, event_id, action, confirmed, occurred_on=None, session_id=None):
    if not confirmed:
        raise ValueError("Explicit confirmation required")
    with transaction(path) as db:
        event = _event(db, group_id, event_id)
        if event["alliance_status"] != "active" or event["group_status"] != "active":
            raise ValueError("Only active groups and alliances can be edited")
        resolve_alliance_scope(db, group_id).require_event_owner(event["alliance_id"])
        if action in ("correct","reopen"):
            return {"event_id": _create_correction(db,event)}
        if action == "discard_correction":
            if event["status"]!="draft" or not event["correction_of"]:
                raise ValueError("Only a correction draft can be discarded")
            _audit(db,event["correction_of"],"event_correction_discarded")
            db.execute("DELETE FROM events WHERE id=?", (event_id,))
            return {"event_id": event["correction_of"]}
        if action == "delete":
            if event["correction_of"] or db.execute("SELECT 1 FROM events WHERE correction_of=?", (event_id,)).fetchone():
                raise ValueError("Discard the correction draft before deleting the event")
            db.execute("UPDATE calendar_occurrences SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT occurrence_id FROM calendar_event_links WHERE event_id=?)", (event_id,))
            _audit(db,event_id,"event_deleted")
            db.execute("DELETE FROM events WHERE id=?", (event_id,))
            return
        if action == "unpublish":
            # Explicit schedule surgery only. Reopen is the safe correction alias.
            if db.execute("SELECT 1 FROM events WHERE correction_of=?", (event_id,)).fetchone():
                raise ValueError("An active correction draft already exists")
            if event["status"] != "published":
                raise ValueError("Only published events can be reopened")
            baseline=json.loads(event["previous_publication_json"]) if event["previous_publication_json"] else _publication_baseline(db,event)
            db.execute("UPDATE events SET status='draft',bear_cycle_complete=0,previous_publication_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", (json.dumps(baseline),event_id))
            db.execute("UPDATE event_sessions SET revision=revision+1 WHERE event_id=?", (event_id,))
        elif action == "date":
            if event["correction_of"]:
                raise ValueError("A correction must keep the original event date")
            if db.execute("SELECT 1 FROM calendar_event_links WHERE event_id=?",(event_id,)).fetchone():
                raise ValueError("Unlink calendar schedules before changing the event date")
            if event["status"] != "draft" or occurred_on is None:
                raise ValueError("Reopen the event before changing its date")
            if db.execute("SELECT 1 FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id WHERE s.event_id=?",(event_id,)).fetchone() or db.execute("SELECT 1 FROM event_participants WHERE event_id=?",(event_id,)).fetchone():
                raise ValueError("Cannot change date after recording results; create a corrected event")
            db.execute("UPDATE events SET occurred_on=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", (occurred_on.isoformat(),event_id))
            db.execute("UPDATE event_sessions SET started_at=? || substr(started_at,11), revision=revision+1 WHERE event_id=?", (occurred_on.isoformat(),event_id))
        elif action == "delete_session":
            if event["correction_of"] and db.execute("""SELECT 1 FROM event_sessions draft
                JOIN event_sessions original ON original.event_id=? AND original.session_key=draft.session_key
                JOIN calendar_event_links l ON l.session_id=original.id
                WHERE draft.event_id=? AND draft.id=?""",(event["correction_of"],event_id,session_id)).fetchone():
                raise ValueError("Calendar-linked sessions cannot be removed or rescheduled in a correction")
            if event["status"] != "draft":
                raise ValueError("Reopen event before removing a session")
            if event["event_type"] in {"alliance_championship","alliance_mobilization"}:
                raise ValueError("Delete the event instead of its only results section")
            db.execute("UPDATE calendar_occurrences SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT occurrence_id FROM calendar_event_links WHERE session_id=? AND event_id=?)", (session_id,event_id))
            if not db.execute("DELETE FROM event_sessions WHERE id=? AND event_id=?", (session_id,event_id)).rowcount:
                raise LookupError("Session not found")
        else:
            raise ValueError("Unsupported action")
        _audit(db,event_id,"event_"+action)
