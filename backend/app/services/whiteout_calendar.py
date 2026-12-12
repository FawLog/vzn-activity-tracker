"""Validated Foundry snapshots; state timing is separate from officer records."""
from datetime import date, datetime, timedelta, timezone
import re
import uuid

from pydantic import BaseModel, ConfigDict, Field

from ..database import transaction

STAMP = r"(\d{1,2}) ([A-Za-z]{3})(?: (\d{4}))? (\d{2}):(\d{2})"
MONTHS = {name: n for n, name in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}

def parse_foundry_window(display, snapshot_date):
    match = re.fullmatch(STAMP + r"\s+[–—-]\s+" + STAMP, display)
    if not match:
        raise ValueError("Unsupported or incomplete source window")
    start, end = match.groups()[:5], match.groups()[5:]
    def stamp(parts, fallback):
        day, month, year, hour, minute = parts
        h, m = int(hour), int(minute)
        if h > 24 or m > 59 or (h == 24 and m != 0):
            raise ValueError("Invalid source clock")
        return datetime(int(year or fallback), MONTHS.get(month, 0), int(day), tzinfo=timezone.utc) + timedelta(hours=h, minutes=m)
    anchor = date.fromisoformat(snapshot_date)
    begin = stamp(start, anchor.year)
    if start[2] is None:
        # Use the year nearest to the snapshot for dates around Jan 1.
        if (begin.date() - anchor).days > 180:
            begin = stamp(start, anchor.year - 1)
        elif (anchor - begin.date()).days > 180:
            begin = stamp(start, anchor.year + 1)
    finish = stamp(end, begin.year)
    if not end[2] and finish < begin and end[1] == "Jan" and start[1] == "Dec":
        finish = stamp(end, begin.year + 1)
    if not timedelta(0) < finish - begin <= timedelta(days=31):
        raise ValueError("Unexpected source window")
    return (begin.strftime("%Y-%m-%dT%H:%MZ"),finish.strftime("%Y-%m-%dT%H:%MZ"))

class FoundryRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(pattern=r"^Foundry Battle$")
    when: str = Field(min_length=10, max_length=100)


class FoundrySnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state_id: int = Field(ge=1, le=99999)
    calendar_date: date
    visible_rows: int = Field(ge=1, le=250)
    foundry: list[FoundryRow] = Field(max_length=8)


class FoundryLegionPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    battle_date: date
    legion_1: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    legion_2: str | None = Field(default=None, pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")


def primary_alliance(db, group_id):
    row = db.execute("""SELECT id,state_id FROM alliances
        WHERE group_id=? AND alliance_type='primary' AND status='active'""", (group_id,)).fetchone()
    if not row:
        raise LookupError("Active primary alliance not found")
    return row


def legacy_cycle_candidates(db, group_id, alliance, start, end):
    return [r[0] for r in db.execute("""SELECT DISTINCT l.cycle_id
        FROM calendar_occurrences l JOIN calendar_occurrences v ON v.cycle_id=l.cycle_id
        WHERE l.group_id=? AND l.alliance_id=? AND l.state_id=? AND l.event_type='foundry'
          AND v.phase='Voting' AND substr(v.starts_at,1,10)=?
          AND l.phase IN ('Legion 1','Legion 2') AND l.schedule_status='scheduled'
          AND substr(l.starts_at,1,10)>=? AND substr(l.starts_at,1,10)<=?
          AND NOT EXISTS (SELECT 1 FROM whiteout_foundry_windows w WHERE w.cycle_id=l.cycle_id)
        """, (group_id,alliance["id"],alliance["state_id"],start[:10],start[:10],
              (datetime.fromisoformat(end) - timedelta(minutes=1)).date().isoformat()))]


def apply_foundry_snapshot(path, group_id, data):
    from .calendar import require_group

    snapshot = FoundrySnapshot.model_validate(data)
    if not 2000 <= snapshot.calendar_date.year <= 2099 or len(snapshot.foundry) > snapshot.visible_rows:
        raise ValueError("Invalid source snapshot date or row count")
    dates = sorted(parse_foundry_window(r.when, snapshot.calendar_date.isoformat()) for r in snapshot.foundry)
    if any(not 2000 <= int(start[:4]) <= 2099 for start,_ in dates):
        raise ValueError("Source dates outside supported range")
    if any(left[1] > right[0] for left,right in zip(dates, dates[1:])):
        raise ValueError("Ambiguous overlapping Foundry windows")
    state_id = str(snapshot.state_id)
    day = snapshot.calendar_date.isoformat()
    with transaction(path) as db:
        require_group(db,group_id,True)
        alliance = primary_alliance(db, group_id)
        if alliance["state_id"] != state_id:
            raise ValueError("Source state does not match the primary alliance")
        feed = db.execute("SELECT calendar_date FROM whiteout_foundry_feed WHERE group_id=? AND state_id=?",
                          (group_id,state_id)).fetchone()
        if not feed and not dates:
            raise ValueError("First import must observe at least one Foundry window")
        if feed and day < feed[0]:
            raise ValueError("Source snapshot is not newer")
        old = db.execute("SELECT * FROM whiteout_foundry_windows WHERE group_id=? AND state_id=?",
                         (group_id,state_id)).fetchall()
        db.execute("""INSERT INTO whiteout_foundry_feed(group_id,state_id,calendar_date) VALUES (?,?,?)
                      ON CONFLICT(group_id,state_id) DO UPDATE SET calendar_date=excluded.calendar_date,
                      refreshed_at=CURRENT_TIMESTAMP""", (group_id,state_id,day))
        exact = {r["starts_at"]:r for r in old}
        reserved = {exact[start]["id"] for start,_ in dates if start in exact}
        used = set()
        for start,end in dates:
            row = exact.get(start)
            if row is None:
                # Match only an unambiguous shifted window, not a new rotation.
                overlaps = [r for r in old if r["active"] and r["id"] not in reserved | used
                            and r["starts_at"]<end and start<r["ends_at"]
                            and abs(datetime.fromisoformat(start)-datetime.fromisoformat(r["starts_at"]))<=timedelta(days=2)]
                if len(overlaps) == 1 and sum(
                    a < overlaps[0]["ends_at"] and overlaps[0]["starts_at"] < b for a,b in dates
                ) == 1:
                    row = overlaps[0]
            if row:
                used.add(row["id"])
                changed = bool(row["cycle_id"] and (row["starts_at"],row["ends_at"]) != (start,end))
                db.execute("""UPDATE whiteout_foundry_windows SET starts_at=?,ends_at=?,active=1,
                    source_changed=MAX(source_changed,?) WHERE id=?""", (start,end,int(changed),row["id"]))
            else:
                candidates = legacy_cycle_candidates(db,group_id,alliance,start,end)
                identity = uuid.uuid4().hex
                db.execute("""INSERT INTO whiteout_foundry_windows(id,group_id,state_id,starts_at,ends_at,cycle_id)
                            VALUES (?,?,?,?,?,?)""",
                           (identity,group_id,state_id,start,end,candidates[0] if len(candidates)==1 else None))
                used.add(identity)
        db.executemany("UPDATE whiteout_foundry_windows SET active=0 WHERE id=? AND active=1",
                       [(r["id"],) for r in old if r["id"] not in used])
        return {"state_id":state_id,"calendar_date":day,"windows":len(dates)}


def configure_legions(path,group_id,window_id,plan):
    from . import calendar

    with transaction(path) as db:
        calendar.require_group(db,group_id,True)
        alliance = primary_alliance(db,group_id)
        row = db.execute("""SELECT * FROM whiteout_foundry_windows
            WHERE id=? AND group_id=? AND state_id=? AND active=1""",
            (window_id,group_id,alliance["state_id"])).fetchone()
        table, event_type = "whiteout_foundry_windows", "foundry"
        if row is None:
            row = db.execute("""SELECT w.* FROM whiteout_state_windows w
                JOIN whiteout_state_feed f USING(group_id,state_id)
                WHERE w.id=? AND w.group_id=? AND w.state_id=? AND w.active=1 AND f.enabled=1
                  AND w.event_type IN ('foundry','canyon')""",
                (window_id,group_id,alliance["state_id"])).fetchone()
            if row is None:
                raise LookupError("Imported battle window not found")
            table, event_type = "whiteout_state_windows", row["event_type"]
        if row["cycle_id"]:
            return {"cycle_id":row["cycle_id"]}
        day = plan.battle_date.isoformat()
        clocks = [plan.legion_1,plan.legion_2]
        if clocks[0] == clocks[1]:
            raise ValueError("Use distinct battle times for the two legions")
        times = [f"{day}T{clock}Z" for clock in clocks if clock]
        if any(not row["starts_at"]<=value<row["ends_at"] for value in times):
            raise ValueError("Legion times must fall inside the imported state window")
        # Never insert across ambiguous legacy schedules or existing ungrouped battle work.
        if table == "whiteout_foundry_windows" and len(legacy_cycle_candidates(db,group_id,alliance,row["starts_at"],row["ends_at"])) > 1:
            raise ValueError("An existing battle schedule needs review before entering legion times")
        if db.execute("""SELECT 1 FROM calendar_occurrences
                WHERE group_id=? AND alliance_id=? AND event_type=?
                AND substr(starts_at,1,10)=? AND (cycle_id IS NOT NULL OR phase IN ('Battle','Legion 1','Legion 2',''))""",
                (group_id,alliance["id"],event_type,day)).fetchone():
            raise ValueError("An existing battle schedule needs review before entering legion times")
        calendar.require_open_cycle_for_grouping(db,group_id,event_type,day,alliance["id"])
        phases = [calendar.CalendarInput(event_type=event_type,scope="alliance",alliance_id=alliance["id"],
                   state_id=alliance["state_id"],phase=f"Legion {i}",precision="minute" if clock else "date",
                   starts_at=f"{day}T{clock}Z" if clock else day,confidence="confirmed" if clock else "estimated")
                   for i,clock in enumerate(clocks,1)]
        for phase in phases:
            calendar.validate_scope(db,group_id,phase)
        created = calendar.insert_cycle(db,group_id,event_type,phases)
        cycle_id = created[0]["cycle_id"]
        db.execute(f"UPDATE {table} SET cycle_id=? WHERE id=?",(cycle_id,window_id))
        return {"cycle_id":cycle_id}
