from __future__ import annotations

import pytest

from app.database import migrate, transaction
from app.services.alliance_scope import resolve_alliance_scope


@pytest.fixture
def scope_db(tmp_path):
    path = str(tmp_path / "scope.sqlite3")
    migrate(path)
    with transaction(path) as db:
        db.executemany(
            "INSERT INTO alliance_groups(id,name,status) VALUES (?,?,?)",
            [("g1", "Group one", "active"), ("g2", "Group two", "active"),
             ("empty", "No primary", "active"), ("archived", "Archived", "archived")],
        )
        db.executemany(
            """INSERT INTO alliances(id,group_id,name,tag,state_id,alliance_type,status)
               VALUES (?,?,?,?,?,?,?)""",
            [("p1", "g1", "Primary one", "ONE", "1001", "primary", "active"),
             ("a1", "g1", "Host one", "A1", "1001", "additional", "active"),
             ("a2", "g1", "Host two", "A2", "1001", "additional", "active"),
             ("old", "g1", "Old host", "OLD", "1001", "additional", "archived"),
             ("p2", "g2", "Primary two", "TWO", "1001", "primary", "active"),
             ("foreign", "g2", "Foreign host", "F", "1001", "additional", "active"),
             ("orphan", "empty", "Auxiliary only", "A", "1001", "additional", "active"),
             ("p3", "archived", "Archived primary", "ARC", "1001", "primary", "active")],
        )
        yield db


def test_primary_owner_and_bear_hosts_are_distinct(scope_db):
    scope = resolve_alliance_scope(scope_db, "g1")
    assert scope.group_id == "g1"
    assert scope.primary_alliance_id == "p1"
    assert scope.bear_host_ids == frozenset({"p1", "a1", "a2"})
    assert scope.require_event_owner() == "p1"
    assert scope.require_event_owner("p1") == "p1"
    for host in ("p1", "a1", "a2"):
        assert scope.require_bear_host(host) == host
    for invalid in ("a1", "a2", "old", "p2", "foreign", "missing"):
        with pytest.raises(ValueError, match="primary alliance"):
            scope.require_event_owner(invalid)
    for invalid in ("old", "p2", "foreign", "missing"):
        with pytest.raises(ValueError, match="Host alliance"):
            scope.require_bear_host(invalid)


def test_scope_isolated_by_group_not_tag_or_state(scope_db):
    scope = resolve_alliance_scope(scope_db, "g2")
    assert scope.primary_alliance_id == "p2"
    assert scope.bear_host_ids == frozenset({"p2", "foreign"})
    with pytest.raises(ValueError, match="Host alliance"):
        scope.require_bear_host("a1")


def test_scope_never_falls_back_to_auxiliary(scope_db):
    with pytest.raises(LookupError, match="Group not found"):
        resolve_alliance_scope(scope_db, "missing")
    with pytest.raises(ValueError, match="Archived group"):
        resolve_alliance_scope(scope_db, "archived")
    with pytest.raises(ValueError, match="active primary alliance"):
        resolve_alliance_scope(scope_db, "empty")
    scope_db.execute("UPDATE alliances SET status='archived' WHERE id='p1'")
    with pytest.raises(ValueError, match="active primary alliance"):
        resolve_alliance_scope(scope_db, "g1")


def test_archiving_host_changes_new_scope_without_deleting_it(scope_db):
    before = resolve_alliance_scope(scope_db, "g1")
    assert before.require_bear_host("a1") == "a1"
    scope_db.execute("UPDATE alliances SET status='archived' WHERE id='a1'")
    after = resolve_alliance_scope(scope_db, "g1")
    assert after.bear_host_ids == frozenset({"p1", "a2"})
    assert after.primary_alliance_id == before.primary_alliance_id
    with pytest.raises(ValueError, match="Host alliance"):
        after.require_bear_host("a1")
    assert scope_db.execute("SELECT status FROM alliances WHERE id='a1'").fetchone()[0] == "archived"
