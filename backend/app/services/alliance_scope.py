"""Resolve the managed alliance and Bear hosts from group configuration.

This domain helper does not grant authorization or reinterpret historical records.
Callers must enforce their existing group/role checks and use the same database
transaction when validating a mutation. Archived alliances remain historical
references but are never eligible new hosts.
"""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass


@dataclass(frozen=True)
class AllianceScope:
    group_id: str
    primary_alliance_id: str
    bear_host_ids: frozenset[str]

    def require_bear_host(self, alliance_id: str) -> str:
        if alliance_id not in self.bear_host_ids:
            raise ValueError("Host alliance must be active in the selected group")
        return alliance_id

    def require_event_owner(self, alliance_id: str | None = None) -> str:
        """Resolve the owner of any new managed event, including Bear cycles."""
        if alliance_id is not None and alliance_id != self.primary_alliance_id:
            raise ValueError("Events must belong to the primary alliance")
        return self.primary_alliance_id


def resolve_alliance_scope(db: sqlite3.Connection, group_id: str) -> AllianceScope:
    """Resolve active primary and hosts; never fall back to an academy."""
    rows = db.execute(
        """SELECT g.status AS group_status, a.id, a.alliance_type
           FROM alliance_groups g
           LEFT JOIN alliances a ON a.group_id = g.id AND a.status = 'active'
           WHERE g.id = ?""",
        (group_id,),
    ).fetchall()
    if not rows:
        raise LookupError("Group not found")
    if rows[0]["group_status"] != "active":
        raise ValueError("Archived group is read-only")
    primaries = [str(row["id"]) for row in rows if row["alliance_type"] == "primary"]
    if len(primaries) != 1:
        raise ValueError("An active primary alliance is required")
    hosts = frozenset(
        str(row["id"]) for row in rows
        if row["alliance_type"] in ("primary", "additional")
    )
    return AllianceScope(group_id, primaries[0], hosts)


def managed_roster_condition(mode: str, primary_alliance_id: str) -> tuple[str, tuple[str, ...]]:
    """SQL predicate for a player_group_profiles row aliased as pgp.

    Current means active with the primary home, not merely observed there.
    Former means a proven primary home (including archived primary profiles)
    but not current. Unknown/unconfirmed and auxiliary-only profiles are not
    part of the managed roster. A published officer-reviewed primary home
    can establish a former member when no conflicting historical interval
    exists. Historical intervals are not rewritten.
    """
    current = "(pgp.status = 'active' AND pgp.primary_alliance_id IS ?)"
    tracked = """(pgp.primary_alliance_id IS ? OR EXISTS (
        SELECT 1 FROM player_primary_alliance_history h
        WHERE h.group_id = pgp.group_id AND h.player_fid = pgp.player_fid
          AND h.alliance_id = ?
    ) OR EXISTS (
        SELECT 1 FROM event_completion_roster r
        JOIN event_completion_reviews v ON v.event_id = r.event_id
        JOIN events e ON e.id = r.event_id
        WHERE r.player_fid = pgp.player_fid
          AND e.alliance_id = ? AND e.status = 'published'
          AND r.home_alliance_id = e.alliance_id
          AND NOT EXISTS (
              SELECT 1 FROM player_primary_alliance_history h
              WHERE h.group_id = pgp.group_id AND h.player_fid = pgp.player_fid
                AND h.alliance_id IS NOT NULL AND h.alliance_id <> e.alliance_id
                AND substr(h.effective_observed_at,1,10) < e.occurred_on
                AND (h.ended_observed_at IS NULL OR substr(h.ended_observed_at,1,10) > e.occurred_on)
          )
          AND NOT EXISTS (
              SELECT 1 FROM player_primary_alliance_history h
              WHERE h.group_id = pgp.group_id AND h.player_fid = pgp.player_fid
                AND h.alliance_id IS NULL
                AND substr(h.effective_observed_at,1,10) < e.occurred_on
                AND (h.ended_observed_at IS NULL OR substr(h.ended_observed_at,1,10) > e.occurred_on)
                AND EXISTS (
                    SELECT 1 FROM player_primary_alliance_history h2
                    WHERE h2.group_id = h.group_id AND h2.player_fid = h.player_fid
                      AND h2.alliance_id IS NOT NULL
                      AND substr(h2.effective_observed_at,1,10) < e.occurred_on
                      AND (h2.ended_observed_at IS NULL OR substr(h2.ended_observed_at,1,10) > e.occurred_on)
                )
          )
    ))"""
    if mode == "current":
        return current, (primary_alliance_id,)
    if mode == "former":
        return f"{tracked} AND NOT {current}", (primary_alliance_id,) * 4
    if mode == "tracked":
        return tracked, (primary_alliance_id,) * 3
    raise ValueError("Unknown managed roster filter")



def managed_event_home(kind, primary, homes, final_row, finalized, tracked, has_rows):
    """Return historical home, inclusion, and ordinary-event evidence fallback.

    A reviewed home can resolve missing history, never a conflicting interval.
    An ordinary primary event may retain saved evidence for a tracked player
    before observations began, without inventing their historical home.
    """
    home = next(iter(homes)) if len(homes) == 1 else None
    if homes in (set(), {None}) and finalized and final_row:
        home = final_row["home_alliance_id"]
    fallback = (kind != "bear_trap" and tracked and home is None
                and homes in (set(), {None}) and has_rows)
    return home, home == primary or fallback, fallback


def event_home_sets(db, group_id, occurred_on):
    homes = {}
    for row in db.execute("""SELECT player_fid,alliance_id FROM player_primary_alliance_history
        WHERE group_id=? AND substr(effective_observed_at,1,10)<?
        AND (ended_observed_at IS NULL OR substr(ended_observed_at,1,10)>?)""",
        (group_id, occurred_on, occurred_on)):
        homes.setdefault(row["player_fid"], set()).add(row["alliance_id"])
    return homes


def managed_event_fids(db: sqlite3.Connection, group_id: str, event) -> set[str]:
    """Shared read projection. Never changes the underlying event evidence."""
    primary = event["alliance_id"]
    homes = event_home_sets(db, group_id, event["occurred_on"])
    finalized = event["status"] == "published" and bool(db.execute(
        "SELECT 1 FROM event_completion_reviews WHERE event_id=?", (event["id"],)
    ).fetchone())
    reviewed = {r["player_fid"]: r for r in db.execute(
        "SELECT * FROM event_completion_roster WHERE event_id=?", (event["id"],)
    )} if finalized else {}
    saved = {r["player_fid"] for r in db.execute("""SELECT DISTINCT r.player_fid
        FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
        WHERE s.event_id=?""", (event["id"],))}
    tracked = set()
    if event["event_type"] != "bear_trap":
        condition, args = managed_roster_condition("tracked", primary)
        tracked = {r["player_fid"] for r in db.execute(
            f"SELECT player_fid FROM player_group_profiles pgp WHERE group_id=? AND {condition}",
            (group_id, *args))}
    return {f for f in homes.keys() | reviewed.keys() | saved
            if managed_event_home(event["event_type"], primary, homes.get(f, set()),
                                  reviewed.get(f), finalized, f in tracked, f in saved)[1]}


def managed_bear_fids(db: sqlite3.Connection, group_id: str, event) -> set[str]:
    """Compatibility name for the existing Bear draft projection."""
    return managed_event_fids(db, group_id, event)
