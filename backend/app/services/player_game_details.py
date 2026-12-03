"""A bounded, read-through-free cache of extra WhiteoutStats player sections."""
from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timedelta
from typing import Any, Protocol

from ..database import connection, transaction
from .player_dossier import array, fid as public_id, identifier, normalize_arena_heroes, normalize_player_boards, whole
from .whiteoutstats import ProviderResponse, _now, _number, _parse_timestamp, _source_observed_at

BATCH_SIZE = 10
MINUTE_RESERVE = 20
DAILY_RESERVE = 500
MIN_PENDING_DELAY = 60
FAILURE_DELAY = 43_200
SUCCESS_DELAY = 86_400
TROOP_TYPES = ("infantry", "lancer", "marksman")


class PlayerDetailsFetcher(Protocol):
    def fetch_usage(self) -> ProviderResponse: ...
    def fetch_player_details(self, fids: list[str]) -> ProviderResponse: ...


# Use exactly the same eligibility for background collection and profile reads.
ELIGIBLE_PRIMARY_FROM = """
    FROM player_group_profiles pgp
    JOIN alliances a ON a.id = pgp.primary_alliance_id AND a.group_id = pgp.group_id
    JOIN alliance_groups g ON g.id = pgp.group_id
    JOIN alliance_sync_settings s ON s.alliance_id = a.id
    WHERE pgp.status = 'active' AND g.status = 'active'
      AND a.status = 'active' AND a.alliance_type = 'primary'
      AND s.sync_enabled = 1 AND s.whiteoutstats_alliance_id IS NOT NULL
"""
_ELIGIBLE = "SELECT pgp.player_fid " + ELIGIBLE_PRIMARY_FROM


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _items(value: Any) -> list:
    return value if isinstance(value, list) else []


def _text(value: Any) -> str | None:
    return (value.strip()[:120] or None) if isinstance(value, str) else None


def _timestamp(value: object) -> str | None:
    parsed = _parse_timestamp(_source_observed_at(value))
    return parsed.isoformat(timespec="microseconds") if parsed else None

# Whiteout Stats uses quality codes 2–6 for green, blue, purple, gold, red,
# respectively (see lordGearTier in its public app.js). Match those actual
# artwork variants from the pinned local catalog, not numeric upgrade levels.
_GEAR_RARITIES = {
    "2": "common", "green": "common", "common": "common",
    "3": "rare", "blue": "rare", "rare": "rare",
    "4": "epic", "purple": "epic", "epic": "epic",
    "5": "mythic", "gold": "mythic", "mythic": "mythic",
    "6": "legendary", "red": "legendary", "legendary": "legendary",
}
_GEAR_SLOTS = {
    "cap": "cap", "hat": "cap", "helmet": "cap", "helm": "cap", "headgear": "cap",
    "watch": "watch", "pocket watch": "watch",
    "coat": "coat", "jacket": "coat", "chestplate": "coat",
    "pants": "pants", "trousers": "pants",
    "ring": "ring", "weapon": "weapon",
}
_GEAR_TIER_SUFFIX = re.compile(r"(?:\s*[-_ ]?\s*)(?:tier\s*|t\s*)([0-9]{1,2})$", re.I)


def _gear_slot(value: object, name: str) -> str | None:
    label = re.sub(r"[\s_-]+", " ", (_text(value) or "").casefold())
    if label in _GEAR_SLOTS:
        return _GEAR_SLOTS[label]
    # Some entries only carry the item name; use whole words, not substrings.
    normalized = re.sub(r"[^a-z]+", " ", name.casefold()).strip()
    for alias in reversed(_GEAR_SLOTS):
        if normalized == alias or normalized.endswith(" " + alias):
            return _GEAR_SLOTS[alias]
    return None


def _gear_rarity(item: dict[str, Any]) -> str | None:
    for value in (item.get("quality_key"), item.get("quality")):
        if isinstance(value, (str, int)) and not isinstance(value, bool):
            label = str(value).strip().casefold()
            if label in _GEAR_RARITIES:
                return _GEAR_RARITIES[label]
    # The tier fallback is a named tier (e.g. "gold T3"). Plain tier
    # numbers are upgrades, not the provider's numeric quality codes.
    tier = _text(item.get("tier"))
    if tier:
        label = _GEAR_TIER_SUFFIX.sub("", tier.casefold()).strip()
        if not label.isdecimal():
            return _GEAR_RARITIES.get(label)
    return None


def _gear_tier(item: dict[str, Any]) -> int | None:
    raw = item.get("tier")
    if isinstance(raw, str) and (match := _GEAR_TIER_SUFFIX.search(raw.strip())):
        return int(match[1])
    tier = _number(raw)
    return tier if tier is not None else _number(item.get("t_level"))


def _normalize(entry: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
    observed = _timestamp(entry.get("cached_at"))
    if entry.get("fresh") is not True or observed is None:
        return None
    player = _dict(entry.get("player"))

    def field(name: str) -> Any:
        return entry.get(name, player.get(name))

    raw_ranks = _dict(field("ranks"))
    boards = normalize_player_boards(raw_ranks)
    heroes = normalize_arena_heroes(field("heroes"))
    ranks = {}
    for key in ("power_rank", "kills_rank", "furnace_rank"):
        rank = _number(raw_ranks.get(key))
        if rank:
            ranks[key] = rank

    troop_section = field("troops")
    troop_source = _dict(troop_section).get("troops", troop_section)
    troop_time = _timestamp(_dict(troop_section).get("troops_checked_at") or field("troops_checked_at"))
    troops: dict[str, dict[str, int | None]] = {}
    for item in map(_dict, _items(troop_source)):
        troop_type = item.get("type")
        tier, fc = _number(item.get("tier")), _number(item.get("fire_crystal_level"))
        if troop_type not in TROOP_TYPES or tier is None or not 1 <= tier <= 12:
            continue
        candidate = {"tier": tier, "fire_crystal_level": fc if fc is not None and fc <= 10 else None}
        previous = troops.get(troop_type)
        if previous is None or (tier, candidate["fire_crystal_level"] or 0) > (previous["tier"], previous["fire_crystal_level"] or 0):
            troops[troop_type] = candidate

    gear_source = _dict(field("chief_gear"))
    gear = None
    if gear_source.get("hidden") is True:
        gear = {"hidden": True, "items": []}
    elif gear_source.get("hidden") is False and isinstance(gear_source.get("items"), list):
        items = []
        for item in map(_dict, gear_source["items"][:6]):
            name = _text(item.get("name"))
            if not name:
                continue
            items.append({
                "name": name, "slot": _gear_slot(item.get("slot"), name), "rarity": _gear_rarity(item),
                "tier": _gear_tier(item), "star": _number(item.get("star")),
                "strength_level": _number(item.get("strength_level")),
                **{key: n for key in ("score", "combat") if (n := whole(item.get(key))) is not None},
                **({"gems": gems} if (gems := [
                    {"id": gem_id, "slot": identifier(g.get("slot"))}
                    for g in map(_dict, array(item.get("gems"), 8)) if (gem_id := identifier(g.get("id")))
                ]) else {}),
            })
        gear = {"hidden": False, "items": items}

    if not (ranks or troops or troop_time or gear is not None or heroes or boards):
        return None
    return observed, {
        "ranks": ranks, "troops": troops, "troops_checked_at": troop_time, "chief_gear": gear,
        "arena_heroes": heroes, "boards": boards, "state_id": public_id(player.get("kid")),
    }


def read_cached(database: sqlite3.Connection, group_id: str, fid: str) -> dict[str, Any] | None:
    row = database.execute(
        f"""SELECT d.source_observed_at, d.details_json, a.state_id AS alliance_state
            FROM player_game_details d
            JOIN player_group_profiles pgp ON pgp.player_fid = d.player_fid AND pgp.group_id = ?
            JOIN alliances a ON a.id = pgp.primary_alliance_id AND a.group_id = pgp.group_id
            WHERE d.player_fid IN ({_ELIGIBLE} AND pgp.group_id = ? AND pgp.player_fid = ?)
              AND d.details_json IS NOT NULL""",
        (group_id, group_id, fid),
    ).fetchone()
    if not row:
        return None
    details = json.loads(row["details_json"])
    state_id = details.get("state_id") or public_id(row["alliance_state"])
    details["state_id"] = state_id
    by_key = {item["key"]: item for item in details.get("boards", [])}
    board_rows = database.execute(
        """SELECT r.board, r.value_json, r.standing, s.checked_at FROM state_player_board_rows r
           JOIN state_player_board_cache s USING (state_id) WHERE r.state_id = ? AND r.player_fid = ?""",
        (state_id, fid),
    )
    for board in board_rows:
        # Do not combine a score and a standing from different timestamps.
        # If the player result only has a position, use the complete board row.
        if by_key.get(board["board"], {}).get("value") is None:
            by_key[board["board"]] = {
                "key": board["board"], "label": None, "value": json.loads(board["value_json"]),
                "rank": board["standing"], "state_board_checked_at": board["checked_at"],
            }
    details["boards"] = list(by_key.values())
    return {**details, "source_observed_at": row["source_observed_at"]}



def sync_due(database_path: str, client: PlayerDetailsFetcher, now: datetime | None = None) -> datetime | None:
    """At most one small batch per scheduler tick; return an account-wide pause if throttled."""
    started_at = now or _now()
    with connection(database_path) as db:
        candidates = db.execute(
            f"""SELECT eligible.player_fid, COALESCE(d.pending_retry, 0) AS pending_retry
                FROM (SELECT DISTINCT player_fid FROM ({_ELIGIBLE})) eligible
                LEFT JOIN player_game_details d USING (player_fid)
                WHERE (d.next_attempt_at IS NULL OR d.next_attempt_at <= ?)
                  AND length(eligible.player_fid) BETWEEN 1 AND 20
                  AND eligible.player_fid NOT GLOB '*[^0-9]*'
                ORDER BY pending_retry DESC, COALESCE(d.next_attempt_at, ?), eligible.player_fid LIMIT ?""",
            (started_at.isoformat(), started_at.isoformat(), BATCH_SIZE),
        ).fetchall()
    if not candidates:
        return None
    try:
        usage = client.fetch_usage()
        if usage.status_code == 429:
            return (now or _now()) + timedelta(seconds=max(60, usage.retry_after or 0))
        if usage.status_code != 200 or usage.body.get("ok") is not True:
            return (now or _now()) + timedelta(minutes=15)
        remaining_minute = _number(_dict(usage.body.get("minute")).get("remaining"))
        remaining_day = _number(_dict(usage.body.get("daily")).get("remaining"))
        count = min(len(candidates), (remaining_minute or 0) - MINUTE_RESERVE, (remaining_day or 0) - DAILY_RESERVE)
        if count <= 0:
            return None
        due = {row["player_fid"]: row["pending_retry"] for row in candidates[:count]}
        response = client.fetch_player_details(list(due))
    except RuntimeError:
        return (now or _now()) + timedelta(minutes=15)
    if response.status_code == 429:
        return (now or _now()) + timedelta(seconds=max(60, response.retry_after or 0))
    if response.status_code != 202 and (response.status_code != 200 or response.body.get("ok") is False):
        return (now or _now()) + timedelta(minutes=15)

    def indexed(name: str) -> dict[str, dict]:
        result = {}
        for item in map(_dict, _items(response.body.get(name))):
            player = _dict(item.get("player"))
            fid = str(item.get("chief_id") or item.get("fid") or player.get("chief_id") or player.get("fid") or "")
            if fid in due:
                result[fid] = item
        return result

    players, pending = indexed("players"), indexed("pending")
    checked_at = now or _now()
    with transaction(database_path) as db:
        for fid, is_follow_up in due.items():
            entry = players.get(fid, {})
            clean = _normalize(entry)
            retry = max(
                _number(entry.get("retry_after")) or 0,
                _number(pending.get(fid, {}).get("retry_after")) or 0,
                response.retry_after or 0,
            )
            refresh = entry.get("refresh")
            still_preparing = (
                response.status_code == 202 or fid in pending or entry.get("pending") is True
                or refresh in ("queued", "running")
                or (entry.get("fresh") is False and refresh is None and retry > 0)
            )
            # One expedited follow-up, then the normal failure cooldown if the
            # provider still isn't ready. Persist this across worker restarts.
            pending_retry = int(clean is None and still_preparing and not is_follow_up)
            if clean:
                delay = SUCCESS_DELAY
            elif pending_retry:
                delay = max(MIN_PENDING_DELAY, retry)
            else:
                delay = max(FAILURE_DELAY, retry)
            next_attempt = (checked_at + timedelta(seconds=min(delay, 604_800))).isoformat()
            observed, details = (clean[0], json.dumps(clean[1])) if clean else (None, None)
            db.execute(
                """INSERT INTO player_game_details
                     (player_fid, source_observed_at, details_json, next_attempt_at, pending_retry)
                   VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT(player_fid) DO UPDATE SET next_attempt_at = excluded.next_attempt_at,
                   pending_retry = excluded.pending_retry,
                   source_observed_at = CASE WHEN player_game_details.source_observed_at IS NULL
                     OR excluded.source_observed_at >= player_game_details.source_observed_at
                     THEN COALESCE(excluded.source_observed_at, player_game_details.source_observed_at)
                     ELSE player_game_details.source_observed_at END,
                   details_json = CASE WHEN player_game_details.source_observed_at IS NULL
                     OR excluded.source_observed_at >= player_game_details.source_observed_at
                     THEN COALESCE(excluded.details_json, player_game_details.details_json)
                     ELSE player_game_details.details_json END""",
                (fid, observed, details, next_attempt, pending_retry),
            )
    return None
