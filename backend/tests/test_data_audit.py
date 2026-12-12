from pathlib import Path
import sqlite3
from app import database
from app.data_audit import audit


def test_audit_clean_snapshot_and_legacy_information(tmp_path:Path):
    path=tmp_path/"audit.sqlite3"
    database.migrate(str(path))
    with database.transaction(str(path)) as db:
        db.execute("INSERT INTO events(id,event_type,occurred_on,status) VALUES ('legacy','bear_trap','2025-01-01','published')")
    before=path.read_bytes()
    result=audit(path)
    assert result["status"]=="ok"
    assert result["migration_version"]== 38
    assert result["foreign_key_violations"]==0
    assert result["information"]["unassigned_legacy_events"]==1
    assert result["information"]["published_without_sessions"]==1
    assert result["information"]["published_without_completion_review"]==1
    assert path.read_bytes()==before


def test_audit_detects_overlapping_history_without_repair(tmp_path:Path):
    path=tmp_path/"audit.sqlite3"
    database.migrate(str(path))
    with database.transaction(str(path)) as db:
        db.execute("INSERT INTO alliance_groups(id,name) VALUES ('g','Test group')")
        db.execute("INSERT INTO alliances(id,group_id,name,tag,state_id,alliance_type) VALUES ('a','g','Primary','P','1001','primary')")
        db.execute("INSERT INTO players(fid,nickname) VALUES ('private-fid','Private nickname')")
        db.execute("INSERT INTO player_group_profiles(player_fid,group_id,primary_alliance_id,status,source_type) VALUES ('private-fid','g','a','active','manual')")
        db.executemany("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('private-fid','g','a',?,'manual')",
                       [("2026-01-01",),("2026-01-02",)])
    result=audit(path)
    assert result["status"]=="review_required"
    assert result["checks"]["history_multiple_open"]==1
    assert result["checks"]["history_overlapping_pairs"]==1
    assert "private-fid" not in str(result) and "Private nickname" not in str(result)
    with database.connection(str(path)) as db:
        assert db.execute("SELECT COUNT(*) FROM player_primary_alliance_history").fetchone()[0]==2


def test_audit_detects_migration_mismatch_and_foreign_key_violation(tmp_path:Path):
    path=tmp_path/"audit.sqlite3"
    database.migrate(str(path))
    with sqlite3.connect(path) as db:
        db.execute("PRAGMA foreign_keys=OFF")
        db.execute("INSERT INTO player_nicknames(player_fid,nickname) VALUES ('missing','Test')")
        db.execute("UPDATE schema_migrations SET checksum='invalid' WHERE version=27")
    result=audit(path)
    assert result["status"]=="review_required"
    assert result["migration_history_ok"] is False
    assert result["foreign_key_violations"]==1
    assert "checks" not in result
