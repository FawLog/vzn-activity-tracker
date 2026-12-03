from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from app import backup, database


def player_count(database_path: Path) -> int:
    with sqlite3.connect(database_path) as connection:
        return int(connection.execute("SELECT COUNT(*) FROM players").fetchone()[0])


def test_backup_verify_and_restore_preserve_a_consistent_snapshot(tmp_path: Path) -> None:
    database_path = tmp_path / "tracker.sqlite3"
    database.migrate(str(database_path))
    with sqlite3.connect(database_path) as connection:
        connection.execute("INSERT INTO players(fid, nickname) VALUES (?, ?)", ("1001", "Before backup"))
        connection.commit()

    backup_path = backup.backup(database_path, tmp_path / "backups")
    backup.verify(backup_path)

    with sqlite3.connect(database_path) as connection:
        connection.execute("INSERT INTO players(fid, nickname) VALUES (?, ?)", ("1002", "After backup"))
        connection.commit()

    backup.restore(backup_path, database_path)

    assert database.migrate(str(database_path)) == 31
    assert player_count(database_path) == 1
    with sqlite3.connect(database_path) as connection:
        restored_player = connection.execute("SELECT fid, nickname FROM players").fetchone()
    assert restored_player == ("1001", "Before backup")


def test_restore_rejects_corrupt_backup_without_replacing_database(tmp_path: Path) -> None:
    database_path = tmp_path / "tracker.sqlite3"
    database.migrate(str(database_path))
    with sqlite3.connect(database_path) as connection:
        connection.execute("INSERT INTO players(fid, nickname) VALUES (?, ?)", ("1001", "Original"))
        connection.commit()

    corrupt_backup = tmp_path / "corrupt.sqlite3"
    corrupt_backup.write_bytes(b"not a sqlite database")

    with pytest.raises((sqlite3.DatabaseError, RuntimeError)):
        backup.restore(corrupt_backup, database_path)

    assert player_count(database_path) == 1


def test_restore_disables_shared_member_access(tmp_path):
    source=tmp_path/"source.sqlite3"
    database.migrate(str(source))
    with database.transaction(str(source)) as db:
        db.execute("INSERT INTO alliance_groups(id,name,status) VALUES ('g','Group','active')")
        db.execute("INSERT INTO member_access VALUES (1,'g','test-hash','old-generation')")
        db.execute("INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at,member_group_id,member_generation) VALUES ('member','csrf',0,1,1,9999999999,'g','old-generation')")
        db.execute("INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at) VALUES ('admin','csrf',1,1,1,9999999999)")
    destination=tmp_path/"restored.sqlite3"
    backup.restore(source,destination)
    with database.connection(str(destination)) as db:
        assert db.execute("SELECT COUNT(*) FROM member_access").fetchone()[0]==0
        assert [row[0] for row in db.execute("SELECT token_hash FROM admin_sessions")]==["admin"]
        assert db.execute("SELECT name FROM alliance_groups WHERE id='g'").fetchone()[0]=="Group"


def test_backup_rejects_missing_and_unrelated_database(tmp_path):
    missing=tmp_path/"missing.sqlite3"
    output=tmp_path/"backups"
    with pytest.raises(FileNotFoundError):
        backup.backup(missing,output)
    assert not missing.exists()
    assert not output.exists()
    unrelated=tmp_path/"unrelated.sqlite3"
    with sqlite3.connect(unrelated) as db:
        db.execute("CREATE TABLE unrelated(id INTEGER)")
    with pytest.raises(RuntimeError,match="Not a migrated"):
        backup.backup(unrelated,output)
    with pytest.raises(RuntimeError,match="Not a migrated"):
        backup.verify(unrelated)
    assert not output.exists()


def test_backup_is_private_atomic_and_does_not_replace_existing_snapshot(tmp_path,monkeypatch):
    from datetime import UTC,datetime
    import os
    class FixedTime:
        @staticmethod
        def now(tz):
            return datetime(2026,1,1,tzinfo=UTC)
    monkeypatch.setattr(backup,"datetime",FixedTime)
    source=tmp_path/"live #?.sqlite3"
    database.migrate(str(source))
    with database.transaction(str(source)) as db:
        db.execute("INSERT INTO players(fid,nickname) VALUES ('before','Before')")
    output=tmp_path/"backups"
    snapshot=backup.backup(source,output)
    assert snapshot.name=="vzn-20260101T000000Z.sqlite3"
    if os.name=="posix":
        assert snapshot.stat().st_mode & 0o777==0o600
    first=snapshot.read_bytes()
    with database.transaction(str(source)) as db:
        db.execute("INSERT INTO players(fid,nickname) VALUES ('after','After')")
    with pytest.raises(RuntimeError,match="already exists"):
        backup.backup(source,output)
    assert snapshot.read_bytes()==first
    assert list(output.iterdir())==[snapshot]
    with pytest.raises(RuntimeError,match="different files"):
        backup.restore(snapshot,snapshot)
    assert snapshot.read_bytes()==first


def test_failed_verification_never_publishes_partial_backup(tmp_path,monkeypatch):
    source=tmp_path/"source.sqlite3"
    database.migrate(str(source))
    output=tmp_path/"backups"
    def fail(_path):
        raise RuntimeError("simulated failed verification")
    monkeypatch.setattr(backup,"verify",fail)
    with pytest.raises(RuntimeError,match="simulated"):
        backup.backup(source,output)
    assert list(output.iterdir())==[]


def test_restore_disables_all_named_access_and_preserves_audit(tmp_path):
    source=tmp_path/"named-source.sqlite3"
    database.migrate(str(source))
    with database.transaction(str(source)) as db:
        db.execute("INSERT INTO alliance_groups(id,name,status) VALUES ('g','Group','active')")
        db.execute("INSERT INTO officer_accounts(id,username,group_id,role,password_hash,generation) VALUES ('o','officer-one','g','officer','hash','old')")
        db.execute("""INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at,account_id,account_generation)
            VALUES ('named','csrf',0,1,1,9999999999,'o','old')""")
        db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('created','event','event-one','officer:officer-one')")
    destination=tmp_path/"named-restored.sqlite3"
    backup.restore(source,destination)
    with database.connection(str(destination)) as db:
        assert db.execute("SELECT enabled FROM officer_accounts WHERE id='o'").fetchone()[0]==0
        assert db.execute("SELECT COUNT(*) FROM admin_sessions WHERE account_id IS NOT NULL").fetchone()[0]==0
        assert db.execute("SELECT actor FROM audit_log").fetchone()[0]=="officer:officer-one"
