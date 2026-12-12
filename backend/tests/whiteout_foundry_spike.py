"""Isolated test-stand adapter, not registered in production."""
from datetime import date, datetime, timedelta, timezone
import re
import sqlite3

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
        return datetime(int(year or fallback), MONTHS[month], int(day), tzinfo=timezone.utc) + timedelta(hours=h, minutes=m)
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

class SourceInbox:
    """One Foundry window for one test group; transitions are deliberately explicit."""
    def __init__(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("""CREATE TABLE incoming (
            id INTEGER PRIMARY KEY CHECK(id=1), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
            cycle_id TEXT, proposed_start TEXT, proposed_end TEXT)""")

    def snapshot(self):
        return self.db.execute("SELECT id,starts_at,ends_at,cycle_id,proposed_start,proposed_end FROM incoming").fetchone()

    def refresh(self, text, snapshot_date):
        if not text:
            return "unavailable"
        begin, end = parse_foundry_window(text, snapshot_date)
        with self.db:
            row = self.snapshot()
            if row is None:
                self.db.execute("INSERT INTO incoming(id,starts_at,ends_at) VALUES(1,?,?)", (begin,end))
                return "new"
            if row[1:3] == (begin,end):
                if row[4] is not None:
                    self.db.execute("UPDATE incoming SET proposed_start=NULL, proposed_end=NULL WHERE id=1")
                return "unchanged"
            # Prototype handles one cycle only. Neither ambiguous shifts nor a new
            # rotation can reassign an already imported record without review.
            self.db.execute("UPDATE incoming SET proposed_start=?,proposed_end=? WHERE id=1", (begin,end))
            return "review"

    def link(self, cycle_id):
        with self.db:
            updated = self.db.execute("UPDATE incoming SET cycle_id=? WHERE id=1 AND (cycle_id IS NULL OR cycle_id=?)", (cycle_id,cycle_id))
            if updated.rowcount != 1:
                raise ValueError("Missing import or already linked to a different cycle")
