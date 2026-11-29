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

    assert database.migrate(str(database_path)) == 26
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
