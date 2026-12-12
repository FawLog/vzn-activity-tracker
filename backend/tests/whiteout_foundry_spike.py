"""Isolated test-stand adapter, not registered in production."""
import sqlite3

from app.services.whiteout_calendar import parse_foundry_window as parse_foundry_window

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
