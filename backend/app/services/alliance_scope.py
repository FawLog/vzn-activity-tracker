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
    part of the managed roster. Historical intervals are not rewritten.
    """
    current = "(pgp.status = 'active' AND pgp.primary_alliance_id IS ?)"
    tracked = """(pgp.primary_alliance_id IS ? OR EXISTS (
        SELECT 1 FROM player_primary_alliance_history h
        WHERE h.group_id = pgp.group_id AND h.player_fid = pgp.player_fid
          AND h.alliance_id = ?
    ))"""
    if mode == "current":
        return current, (primary_alliance_id,)
    if mode == "former":
        return f"{tracked} AND NOT {current}", (primary_alliance_id,) * 3
    if mode == "tracked":
        return tracked, (primary_alliance_id,) * 2
    raise ValueError("Unknown managed roster filter")
