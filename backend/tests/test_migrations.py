from __future__ import annotations

import shutil
import sqlite3
from pathlib import Path

import pytest

from app import database


def copy_migrations(tmp_path: Path) -> Path:
    target = tmp_path / "migrations"
    shutil.copytree(database.MIGRATIONS_DIR, target)
    return target


def test_migrations_are_idempotent(tmp_path: Path) -> None:
    database_path = str(tmp_path / "idempotent.sqlite3")

    assert database.migrate(database_path) == 38
    assert database.migrate(database_path) == 38


def test_modified_applied_migration_is_rejected(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    migration_directory = copy_migrations(tmp_path)
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    database_path = str(tmp_path / "modified.sqlite3")
    database.migrate(database_path)

    first_migration = migration_directory / "0001_initial.sql"
    first_migration.write_text(
        first_migration.read_text(encoding="utf-8") + "\n-- modified\n",
        encoding="utf-8",
    )

    with pytest.raises(RuntimeError, match="modified after it was applied"):
        database.migrate(database_path)


def test_migration_versions_must_be_contiguous(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    migration_directory = copy_migrations(tmp_path)
    (migration_directory / f"{max(int(p.name.split('_', 1)[0]) for p in migration_directory.glob('*.sql')) + 2:04d}_gap.sql").write_text("SELECT 1;\n", encoding="utf-8")
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)

    with pytest.raises(RuntimeError, match="unique, contiguous"):
        database.migrate(str(tmp_path / "gap.sqlite3"))


def test_applied_migration_file_cannot_disappear(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    migration_directory = copy_migrations(tmp_path)
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    database_path = str(tmp_path / "missing.sqlite3")
    database.migrate(database_path)
    (migration_directory / "0006_whiteoutstats_roster_completeness.sql").unlink()
    (migration_directory / "0007_normalize_whiteoutstats_avatar_hosts.sql").unlink()

    (migration_directory / "0008_event_sessions.sql").unlink()
    (migration_directory / "0009_bear_session_hosts.sql").unlink()
    (migration_directory / "0010_event_completion.sql").unlink()
    (migration_directory / "0011_foundry_session_details.sql").unlink()
    (migration_directory / "0012_calendar.sql").unlink()
    (migration_directory / "0013_state_calendar_profiles.sql").unlink()
    (migration_directory / "0014_calendar_series_rules.sql").unlink()
    (migration_directory / "0015_calendar_cycles.sql").unlink()
    (migration_directory / "0016_calendar_event_links.sql").unlink()
    (migration_directory / "0017_calendar_session_links.sql").unlink()
    (migration_directory / "0018_calendar_entry_grouping.sql").unlink()
    (migration_directory / "0019_calendar_rolling.sql").unlink()
    (migration_directory / "0020_calendar_templates.sql").unlink()
    (migration_directory / "0021_foundry_cycles.sql").unlink()
    (migration_directory / "0022_calendar_cycle_series.sql").unlink()
    (migration_directory / "0023_calendar_follow_rules.sql").unlink()
    (migration_directory / "0024_canyon_battle_summary.sql").unlink()
    (migration_directory / "0025_member_access.sql").unlink()
    (migration_directory / "0026_foundry_report.sql").unlink()
    (migration_directory / "0027_publication_baseline.sql").unlink()
    (migration_directory / "0028_officer_accounts.sql").unlink()
    (migration_directory / "0029_player_game_details.sql").unlink()
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()

    with pytest.raises(RuntimeError, match="files are missing: 0006, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0016, 0017, 0018, 0019, 0020, 0021, 0022, 0023, 0024, 0025, 0026, 0027, 0028, 0029, 0030, 0031, 0032, 0033, 0034, 0035, 0036, 0037, 0038"):
        database.migrate(database_path)


def test_v2_database_data_is_preserved_by_multi_alliance_migration(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    migration_directory = copy_migrations(tmp_path)
    for migration in [*migration_directory.glob("000[3456789]_*.sql"), *migration_directory.glob("0010_*.sql"), *migration_directory.glob("0011_*.sql"), *migration_directory.glob("0012_*.sql"), *migration_directory.glob("0013_*.sql"), *migration_directory.glob("0014_*.sql"), *migration_directory.glob("0015_*.sql"), *migration_directory.glob("0016_*.sql"), *migration_directory.glob("0017_*.sql"), *migration_directory.glob("0018_*.sql"), *migration_directory.glob("0019_*.sql"), *migration_directory.glob("0020_*.sql"), *migration_directory.glob("0021_*.sql"), *migration_directory.glob("0022_*.sql"), *migration_directory.glob("0023_*.sql"), *migration_directory.glob("0024_*.sql"), *migration_directory.glob("0025_*.sql"), *migration_directory.glob("0026_*.sql"), *migration_directory.glob("0027_*.sql"), *migration_directory.glob("0028_*.sql"), *migration_directory.glob("0029_*.sql"), *migration_directory.glob("0030_*.sql"), *migration_directory.glob("0031_*.sql"), *migration_directory.glob("0032_*.sql"), *migration_directory.glob("0033_*.sql"), *migration_directory.glob("0034_*.sql"), *migration_directory.glob("0035_*.sql"), *migration_directory.glob("0036_*.sql"), *migration_directory.glob("0037_*.sql"), *migration_directory.glob("0038_*.sql")]:
        migration.unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    database_path = str(tmp_path / "legacy.sqlite3")
    assert database.migrate(database_path) == 2
    with sqlite3.connect(database_path) as legacy:
        legacy.execute("INSERT INTO players(fid, nickname) VALUES ('legacy-fid', 'Legacy Player')")
        legacy.execute("INSERT INTO player_nicknames(player_fid, nickname) VALUES ('legacy-fid', 'Legacy Player')")
        legacy.execute("INSERT INTO events(id, event_type, occurred_on, status) VALUES ('legacy-event', 'foundry', '2026-01-01', 'draft')")
        legacy.execute("""INSERT INTO event_participants(event_id, player_fid, presence_status, roster_role, raw_points)
                          VALUES ('legacy-event', 'legacy-fid', 'unknown', 'main', 0)""")
        legacy.execute("INSERT INTO audit_log(action, entity_type, entity_id, actor) VALUES ('created', 'event', 'legacy-event', 'admin')")
    monkeypatch.setattr(database, "MIGRATIONS_DIR", Path(__file__).resolve().parents[1] / "migrations")
    assert database.migrate(database_path) == 38
    with sqlite3.connect(database_path) as migrated:
        assert migrated.execute("SELECT nickname FROM players WHERE fid = 'legacy-fid'").fetchone()[0] == "Legacy Player"
        assert migrated.execute("SELECT alliance_id FROM events WHERE id = 'legacy-event'").fetchone()[0] is None
        assert migrated.execute("SELECT raw_points FROM event_participants WHERE event_id = 'legacy-event'").fetchone()[0] == 0
        assert migrated.execute("SELECT actor FROM audit_log WHERE entity_id = 'legacy-event'").fetchone()[0] == "admin"
        assert migrated.execute("SELECT COUNT(*) FROM alliance_groups").fetchone()[0] == 0
        assert migrated.execute("PRAGMA integrity_check").fetchone()[0] == "ok"


def test_avatar_hostname_migration_is_exact_and_idempotent(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    migration_directory = copy_migrations(tmp_path)
    (migration_directory / "0007_normalize_whiteoutstats_avatar_hosts.sql").unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    database_path = str(tmp_path / "avatars.sqlite3")
    (migration_directory / "0008_event_sessions.sql").unlink()
    (migration_directory / "0009_bear_session_hosts.sql").unlink()
    (migration_directory / "0010_event_completion.sql").unlink()
    (migration_directory / "0011_foundry_session_details.sql").unlink()
    (migration_directory / "0012_calendar.sql").unlink()
    (migration_directory / "0013_state_calendar_profiles.sql").unlink()
    (migration_directory / "0014_calendar_series_rules.sql").unlink()
    (migration_directory / "0015_calendar_cycles.sql").unlink()
    (migration_directory / "0016_calendar_event_links.sql").unlink()
    (migration_directory / "0017_calendar_session_links.sql").unlink()
    (migration_directory / "0018_calendar_entry_grouping.sql").unlink()
    (migration_directory / "0019_calendar_rolling.sql").unlink()
    (migration_directory / "0020_calendar_templates.sql").unlink()
    (migration_directory / "0021_foundry_cycles.sql").unlink()
    (migration_directory / "0022_calendar_cycle_series.sql").unlink()
    (migration_directory / "0023_calendar_follow_rules.sql").unlink()
    (migration_directory / "0024_canyon_battle_summary.sql").unlink()
    (migration_directory / "0025_member_access.sql").unlink()
    (migration_directory / "0026_foundry_report.sql").unlink()
    (migration_directory / "0027_publication_baseline.sql").unlink()
    (migration_directory / "0028_officer_accounts.sql").unlink()
    (migration_directory / "0029_player_game_details.sql").unlink()
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    assert database.migrate(database_path) == 6

    obsolete = "https://gof-format-avatar.akamaized.net/avatar.png?size=64"
    canonical = "https://gof-formal-avatar.akamaized.net/avatar.png?size=64"
    unrelated = "https://gof-format-avatar.akamaized.net.example.test/avatar.png"
    with sqlite3.connect(database_path) as connection:
        for index, url in enumerate((obsolete, canonical, unrelated), start=1):
            connection.execute(
                """INSERT INTO player_whiteoutstats_profiles(player_fid, group_id, avatar_url, observed_at, received_at)
                   VALUES (?, ?, ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')""",
                (f"player-{index}", f"group-{index}", url),
            )
        connection.commit()

    monkeypatch.setattr(database, "MIGRATIONS_DIR", Path(__file__).resolve().parents[1] / "migrations")
    assert database.migrate(database_path) == 38
    assert database.migrate(database_path) == 38
    with sqlite3.connect(database_path) as connection:
        urls = [row[0] for row in connection.execute(
            "SELECT avatar_url FROM player_whiteoutstats_profiles ORDER BY player_fid"
        )]
    assert urls == [canonical, canonical, unrelated]


def test_foundry_migration_preserves_existing_cycle_links(tmp_path,monkeypatch):
    migration_directory=copy_migrations(tmp_path)
    (migration_directory/"0021_foundry_cycles.sql").unlink()
    (migration_directory/"0022_calendar_cycle_series.sql").unlink()
    (migration_directory/"0023_calendar_follow_rules.sql").unlink()
    (migration_directory/"0024_canyon_battle_summary.sql").unlink()
    (migration_directory / "0025_member_access.sql").unlink()
    (migration_directory / "0026_foundry_report.sql").unlink()
    (migration_directory / "0027_publication_baseline.sql").unlink()
    (migration_directory / "0028_officer_accounts.sql").unlink()
    (migration_directory / "0029_player_game_details.sql").unlink()
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database,"MIGRATIONS_DIR",migration_directory)
    path=str(tmp_path/"cycle-migration.sqlite3")
    assert database.migrate(path)==20
    # Use a minimal valid existing group and state-scope cycle; exact original IDs survive.
    with sqlite3.connect(path) as db:
        db.execute("INSERT INTO alliance_groups(id,name,status) VALUES ('old-group','Old','active')")
        db.execute("INSERT INTO calendar_cycles(id,group_id,kind) VALUES ('old-cycle','old-group','svs')")
        db.execute("""INSERT INTO calendar_occurrences(id,group_id,cycle_id,event_type,scope,state_id,starts_at,precision,confidence,phase)
            VALUES ('old-phase','old-group','old-cycle','svs_preparation','state','1001','2026-01-01','date','confirmed','Preparation')""")
    monkeypatch.setattr(database,"MIGRATIONS_DIR",Path(__file__).resolve().parents[1]/"migrations")
    assert database.migrate(path)== 38
    with database.connection(path) as db:
        assert db.execute("SELECT cycle_id FROM calendar_occurrences WHERE id='old-phase'").fetchone()[0]=="old-cycle"
        assert db.execute("SELECT kind FROM calendar_cycles WHERE id='old-cycle'").fetchone()[0]=="svs"
        assert db.execute("PRAGMA foreign_key_check").fetchall()==[]


def test_member_access_migration_preserves_legacy_admin_and_anonymous_sessions(tmp_path,monkeypatch):
    migration_directory=copy_migrations(tmp_path)
    (migration_directory/"0025_member_access.sql").unlink()
    (migration_directory/"0026_foundry_report.sql").unlink()
    (migration_directory/"0027_publication_baseline.sql").unlink()
    (migration_directory/"0028_officer_accounts.sql").unlink()
    (migration_directory / "0029_player_game_details.sql").unlink()
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database,"MIGRATIONS_DIR",migration_directory)
    path=str(tmp_path/"member-migration.sqlite3")
    assert database.migrate(path)==24
    with database.transaction(path) as db:
        db.executemany("INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at) VALUES (?,?,?,1,1,9999999999)",[("admin","a",1),("anonymous","b",0)])
    monkeypatch.setattr(database,"MIGRATIONS_DIR",Path(__file__).resolve().parents[1]/"migrations")
    assert database.migrate(path)== 38
    with database.connection(path) as db:
        assert [tuple(row) for row in db.execute("SELECT token_hash,is_authenticated,member_group_id,member_generation FROM admin_sessions ORDER BY token_hash")]==[("admin",1,None,None),("anonymous",0,None,None)]
        assert db.execute("SELECT COUNT(*) FROM member_access").fetchone()[0]==0


def test_officer_migration_preserves_v27_owner_member_and_anonymous(tmp_path,monkeypatch):
    migration_directory=copy_migrations(tmp_path)
    (migration_directory/"0028_officer_accounts.sql").unlink()
    (migration_directory / "0029_player_game_details.sql").unlink()
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database,"MIGRATIONS_DIR",migration_directory)
    path=str(tmp_path/"officer-upgrade.sqlite3")
    assert database.migrate(path)==27
    with database.transaction(path) as db:
        db.execute("INSERT INTO alliance_groups(id,name,status) VALUES ('g','Group','active')")
        db.execute("INSERT INTO member_access VALUES (1,'g','hash','generation')")
        db.execute("INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at) VALUES ('owner','a',1,1,1,9999999999),('anon','b',0,1,1,9999999999)")
        db.execute("INSERT INTO admin_sessions(token_hash,csrf_token,is_authenticated,created_at,updated_at,expires_at,member_group_id,member_generation) VALUES ('member','c',0,1,1,9999999999,'g','generation')")
    monkeypatch.setattr(database,"MIGRATIONS_DIR",Path(__file__).resolve().parents[1]/"migrations")
    assert database.migrate(path)== 38
    assert database.migrate(path)== 38
    with database.connection(path) as db:
        assert [tuple(r) for r in db.execute("SELECT token_hash,is_authenticated,member_group_id,account_id FROM admin_sessions ORDER BY token_hash")]==[("anon",0,None,None),("member",0,"g",None),("owner",1,None,None)]
        assert [tuple(row) for row in db.execute("SELECT group_id,password_hash,generation FROM member_access")]==[("g","hash","generation")]
        assert db.execute("SELECT COUNT(*) FROM officer_accounts").fetchone()[0]==0
        assert db.execute("PRAGMA foreign_key_check").fetchall()==[]


def test_v29_upgrade_requeues_uncached_player_details_without_disturbing_good_snapshot(tmp_path, monkeypatch):
    migration_directory = copy_migrations(tmp_path)
    (migration_directory / "0030_player_game_details_pending_retry.sql").unlink()
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    path = str(tmp_path / "player-details-upgrade.sqlite3")
    assert database.migrate(path) == 29
    future = "2099-12-03T22:00:00+00:00"
    observed = "2026-12-03T18:00:00+00:00"
    with database.transaction(path) as db:
        db.executemany("INSERT INTO players(fid,nickname) VALUES (?,?)", [("101","Queued"),("102","Saved")])
        db.executemany("INSERT INTO player_game_details VALUES (?,?,?,?)", [
            ("101", None, None, future), ("102", observed, '{"ranks":{"power_rank":50}}', future),
        ])
    source = Path(__file__).resolve().parents[1] / "migrations" / "0030_player_game_details_pending_retry.sql"
    shutil.copyfile(source, migration_directory / source.name)
    assert database.migrate(path) == 30
    assert database.migrate(path) == 30
    with database.connection(path) as db:
        assert [tuple(row) for row in db.execute(
            "SELECT player_fid, source_observed_at, details_json, next_attempt_at, pending_retry FROM player_game_details ORDER BY player_fid"
        )] == [
            ("101", None, None, "1970-01-01T00:00:00+00:00", 0),
            ("102", observed, '{"ranks":{"power_rank":50}}', future, 0),
        ]


def test_v30_gear_refresh_requeues_only_visible_legacy_items(tmp_path, monkeypatch):
    migration_directory = copy_migrations(tmp_path)
    (migration_directory / "0031_player_gear_icon_metadata.sql").unlink()
    (migration_directory / "0032_player_dossier_boards.sql").unlink()
    (migration_directory / "0033_player_game_refresh.sql").unlink()
    (migration_directory / "0034_group_member_access.sql").unlink()
    (migration_directory / "0035_event_correction_drafts.sql").unlink()
    (migration_directory / "0036_whiteout_foundry_calendar.sql").unlink()
    (migration_directory / "0037_whiteout_state_calendar.sql").unlink()
    (migration_directory / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", migration_directory)
    path = str(tmp_path / "gear-visual-upgrade.sqlite3")
    assert database.migrate(path) == 30
    future = "2099-12-03T22:00:00+00:00"
    observed = "2026-12-03T18:00:00+00:00"
    legacy = '{"chief_gear":{"hidden":false,"items":[{"name":"Helmet"}]}}'
    hidden = '{"chief_gear":{"hidden":true,"items":[]}}'
    known = '{"chief_gear":{"hidden":false,"items":[{"name":"Helmet","slot":null,"rarity":null}]}}'
    no_gear = '{"ranks":{"power_rank":4}}'
    snapshots = [("1",legacy,0),("2",hidden,0),("3",known,0),("4",legacy,1),("5",no_gear,0)]
    with database.transaction(path) as db:
        db.executemany("INSERT INTO players(fid,nickname) VALUES (?,?)", [(fid,fid) for fid,_,_ in snapshots])
        db.executemany("INSERT INTO player_game_details VALUES (?,?,?,?,?)", [
            (fid, observed, snapshot, future, retry) for fid,snapshot,retry in snapshots
        ])
    source = Path(__file__).resolve().parents[1] / "migrations" / "0031_player_gear_icon_metadata.sql"
    shutil.copyfile(source, migration_directory / source.name)
    assert database.migrate(path) == 31
    assert database.migrate(path) == 31
    with database.connection(path) as db:
        assert [tuple(row) for row in db.execute(
            "SELECT player_fid, source_observed_at, details_json, next_attempt_at, pending_retry FROM player_game_details ORDER BY player_fid"
        )] == [
            (fid, observed, snapshot, "1970-01-01T00:00:00+00:00" if fid=="1" else future, retry)
            for fid,snapshot,retry in snapshots
        ]


def test_v31_dossier_requeues_legacy_snapshots_but_keeps_pending_backoff(tmp_path, monkeypatch):
    legacy = copy_migrations(tmp_path)
    (legacy / "0032_player_dossier_boards.sql").unlink()
    (legacy / "0033_player_game_refresh.sql").unlink()
    (legacy / "0034_group_member_access.sql").unlink()
    (legacy / "0035_event_correction_drafts.sql").unlink()
    (legacy / "0036_whiteout_foundry_calendar.sql").unlink()
    (legacy / "0037_whiteout_state_calendar.sql").unlink()
    (legacy / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", legacy)
    path = str(tmp_path / "v31-dossier.sqlite3")
    assert database.migrate(path) == 31
    attempt = "2099-12-03T22:00:00+00:00"
    observed = "2026-12-03T18:00:00+00:00"
    old = '{"ranks":{}}'
    with database.transaction(path) as db:
        db.executemany("INSERT INTO players(fid,nickname) VALUES (?,?)", [("1","Legacy"),("2","Pending")])
        db.executemany("INSERT INTO player_game_details VALUES (?,?,?,?,?)",
                       [("1",observed,old,attempt,0),("2",observed,old,attempt,1)])
    monkeypatch.setattr(database, "MIGRATIONS_DIR", Path(__file__).resolve().parents[1] / "migrations")
    assert database.migrate(path) == 38
    assert database.migrate(path) == 38
    with database.connection(path) as db:
        assert [tuple(row) for row in db.execute(
            "SELECT player_fid,details_json,next_attempt_at,pending_retry FROM player_game_details ORDER BY player_fid"
        )] == [("1",old,"1970-01-01T00:00:00+00:00",0),("2",old,attempt,1)]
        assert db.execute("SELECT COUNT(*) FROM state_player_board_rows").fetchone()[0] == 0


def test_v32_manual_refresh_preserves_existing_snapshot_and_schedule(tmp_path, monkeypatch):
    legacy = copy_migrations(tmp_path)
    (legacy / "0033_player_game_refresh.sql").unlink()
    (legacy / "0034_group_member_access.sql").unlink()
    (legacy / "0035_event_correction_drafts.sql").unlink()
    (legacy / "0036_whiteout_foundry_calendar.sql").unlink()
    (legacy / "0037_whiteout_state_calendar.sql").unlink()
    (legacy / "0038_whiteout_state_workspaces.sql").unlink()
    monkeypatch.setattr(database, "MIGRATIONS_DIR", legacy)
    path = str(tmp_path / "v32-refresh.sqlite3")
    assert database.migrate(path) == 32
    with database.transaction(path) as db:
        db.execute("INSERT INTO players(fid,nickname) VALUES ('101','Scout')")
        db.execute("INSERT INTO player_game_details VALUES ('101','observed','{}','scheduled',1)")
    monkeypatch.setattr(database, "MIGRATIONS_DIR", Path(__file__).resolve().parents[1] / "migrations")
    assert database.migrate(path) == 38
    assert database.migrate(path) == 38
    with database.connection(path) as db:
        assert tuple(db.execute("SELECT * FROM player_game_details").fetchone()) == (
            "101", "observed", "{}", "scheduled", 1, None, None, None,
        )
