"""Read-only, aggregate-only VZN database audit; run on a verified snapshot.

No repair, migration, authentication data, FIDs, private notes or raw evidence
is emitted. A nonzero exit means review is required, not that data was changed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from .backup import open_readonly, require_tracker_schema
from .database import MIGRATIONS_DIR

CHECKS = {
    "active_groups_without_one_primary": """
        SELECT COUNT(*) FROM alliance_groups g WHERE g.status='active' AND
        (SELECT COUNT(*) FROM alliances a WHERE a.group_id=g.id
         AND a.status='active' AND a.alliance_type='primary')<>1""",
    "profile_home_cross_group": """
        SELECT COUNT(*) FROM player_group_profiles p JOIN alliances a ON a.id=p.primary_alliance_id
        WHERE a.group_id<>p.group_id""",
    "history_home_cross_group": """
        SELECT COUNT(*) FROM player_primary_alliance_history h JOIN alliances a ON a.id=h.alliance_id
        WHERE a.group_id<>h.group_id""",
    "history_invalid_time": """
        SELECT COUNT(*) FROM player_primary_alliance_history
        WHERE julianday(effective_observed_at) IS NULL OR (ended_observed_at IS NOT NULL AND
        (julianday(ended_observed_at) IS NULL OR julianday(ended_observed_at)<=julianday(effective_observed_at)))""",
    "history_multiple_open": """
        SELECT COUNT(*) FROM (SELECT group_id,player_fid FROM player_primary_alliance_history
        WHERE ended_observed_at IS NULL GROUP BY group_id,player_fid HAVING COUNT(*)>1)""",
    "history_overlapping_pairs": """
        SELECT COUNT(*) FROM player_primary_alliance_history a
        JOIN player_primary_alliance_history b ON a.group_id=b.group_id AND a.player_fid=b.player_fid AND a.id<b.id
        WHERE (b.ended_observed_at IS NULL OR julianday(a.effective_observed_at)<julianday(b.ended_observed_at))
          AND (a.ended_observed_at IS NULL OR julianday(b.effective_observed_at)<julianday(a.ended_observed_at))""",
    "session_host_cross_group": """
        SELECT COUNT(*) FROM event_sessions s JOIN events e ON e.id=s.event_id
        JOIN alliances owner ON owner.id=e.alliance_id JOIN alliances host ON host.id=s.host_alliance_id
        WHERE owner.group_id<>host.group_id""",
    "session_roster_without_group_profile": """
        SELECT COUNT(*) FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
        JOIN events e ON e.id=s.event_id JOIN alliances a ON a.id=e.alliance_id
        WHERE NOT EXISTS (SELECT 1 FROM player_group_profiles p
          WHERE p.group_id=a.group_id AND p.player_fid=r.player_fid)""",
    "completion_home_cross_group": """
        SELECT COUNT(*) FROM event_completion_roster r JOIN events e ON e.id=r.event_id
        JOIN alliances owner ON owner.id=e.alliance_id JOIN alliances home ON home.id=r.home_alliance_id
        WHERE owner.group_id<>home.group_id""",
    "completion_rows_without_review": """
        SELECT COUNT(*) FROM event_completion_roster r WHERE NOT EXISTS
        (SELECT 1 FROM event_completion_reviews v WHERE v.event_id=r.event_id)""",
    "calendar_session_event_mismatch": """
        SELECT COUNT(*) FROM calendar_event_links l JOIN event_sessions s ON s.id=l.session_id
        WHERE s.event_id<>l.event_id""",
}

INFORMATION = {
    "unassigned_legacy_events": "SELECT COUNT(*) FROM events WHERE alliance_id IS NULL",
    "published_without_sessions": """SELECT COUNT(*) FROM events e WHERE e.status='published'
        AND NOT EXISTS (SELECT 1 FROM event_sessions s WHERE s.event_id=e.id)""",
    "published_without_completion_review": """SELECT COUNT(*) FROM events e WHERE e.status='published'
        AND NOT EXISTS (SELECT 1 FROM event_completion_reviews v WHERE v.event_id=e.id)""",
    "unconfirmed_profiles": "SELECT COUNT(*) FROM player_group_profiles WHERE status='unconfirmed'",
}

def audit(path: Path) -> dict:
    with closing(open_readonly(path)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        integrity_ok = all(row[0]=="ok" for row in db.execute("PRAGMA integrity_check"))
        if not integrity_ok:
            return {"status":"review_required","integrity_ok":False}
        require_tracker_schema(db)
        expected = [(int(p.name.split("_",1)[0]),p.name,
                     hashlib.sha256(p.read_text(encoding="utf-8").encode("utf-8")).hexdigest())
                    for p in sorted(MIGRATIONS_DIR.glob("[0-9][0-9][0-9][0-9]_*.sql"))]
        applied = db.execute("SELECT version,name,checksum FROM schema_migrations ORDER BY version").fetchall()
        migration_ok = bool(expected) and applied==expected and [x[0] for x in expected]==list(range(1,len(expected)+1))
        # An older/newer or modified schema must not be interpreted by current domain SQL.
        result = {"integrity_ok":True,"migration_history_ok":migration_ok,
                  "migration_version":max((r[0] for r in applied),default=0),
                  "foreign_key_violations":sum(1 for _ in db.execute("PRAGMA foreign_key_check"))}
        if not migration_ok:
            return {**result,"status":"review_required"}
        checks={key:db.execute(sql).fetchone()[0] for key,sql in CHECKS.items()}
        info={key:db.execute(sql).fetchone()[0] for key,sql in INFORMATION.items()}
        return {**result,"status":"review_required" if result["foreign_key_violations"] or any(checks.values()) else "ok",
                "checks":checks,"information":info}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot",type=Path)
    args=parser.parse_args()
    try:
        result=audit(args.snapshot)
    except (OSError,sqlite3.Error,RuntimeError,ValueError):
        result={"status":"review_required","error":"Database could not be audited"}
    print(json.dumps(result,sort_keys=True,indent=2))
    raise SystemExit(0 if result["status"]=="ok" else 1)

if __name__=="__main__":
    main()
