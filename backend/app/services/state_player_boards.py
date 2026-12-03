"""Shared top-100 snapshots: one bounded refresh, never one call per profile."""
from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Protocol

from ..database import connection, transaction
from .player_dossier import array, board_key, board_standing, board_value, fid, obj
from .player_game_details import DAILY_RESERVE, MINUTE_RESERVE, ELIGIBLE_PRIMARY_FROM
from .whiteoutstats import ProviderResponse, _now, _number


class StateBoardsFetcher(Protocol):
    def fetch_usage(self) -> ProviderResponse: ...
    def fetch_state_boards(self, state_id: str) -> ProviderResponse: ...


def normalize_state_boards(body: dict) -> list[tuple[str, str, int | float | str, int]] | None:
    nested = obj(body.get("state"))
    boards = next((
        root.get(key) for root in (body, nested) for key in ("boards", "leaderboards", "ranks")
        if isinstance(root.get(key), (dict, list))
    ), None)
    if boards is None:
        return None
    entries = boards.items() if isinstance(boards, dict) else enumerate(boards[:40], 1000)
    recognized = set()
    rows = {}
    for raw_key, value in entries:
        data = obj(value)
        key = board_key(data.get("key"), data.get("rank_type"), data.get("type"), data.get("board"),
                        data.get("slug"), raw_key, data.get("name"))
        if not key:
            continue
        listed = value if isinstance(value, list) else next(
            (data[k] for k in ("rows", "players", "entries", "items") if isinstance(data.get(k), list)), None
        )
        if listed is None:
            continue
        recognized.add(key)
        for i, raw in enumerate(array(listed, 100), 1):
            item = obj(raw)
            chief = fid(item.get("chief_id") or item.get("fid"))
            score = board_value(item, key)
            if chief and score is not None:
                rows.setdefault((chief, key), (chief, key, score, board_standing(item) or i))
    # A missing/unrecognized response is not evidence that the tables are empty.
    return list(rows.values()) if recognized else None


def sync_due_state_boards(database_path: str, client: StateBoardsFetcher, now: datetime | None = None) -> datetime | None:
    started = now or _now()
    with connection(database_path) as db:
        state = db.execute(
            f"""SELECT eligible.state_id FROM (
                    SELECT DISTINCT a.state_id {ELIGIBLE_PRIMARY_FROM}
                ) eligible LEFT JOIN state_player_board_cache b USING (state_id)
                WHERE length(eligible.state_id) BETWEEN 1 AND 12
                  AND eligible.state_id NOT GLOB '*[^0-9]*'
                  AND (b.next_attempt_at IS NULL OR b.next_attempt_at <= ?)
                ORDER BY COALESCE(b.next_attempt_at, ?), eligible.state_id LIMIT 1""",
            (started.isoformat(), started.isoformat()),
        ).fetchone()
    if state is None:
        return None
    kid = state["state_id"]
    response = None
    try:
        usage = client.fetch_usage()
        if usage.status_code == 429:
            return (now or _now()) + timedelta(seconds=min(604_800, max(60, usage.retry_after or 0)))
        if usage.status_code == 200 and usage.body.get("ok") is True:
            minute = _number(obj(usage.body.get("minute")).get("remaining"))
            daily = _number(obj(usage.body.get("daily")).get("remaining"))
            if (minute or 0) <= MINUTE_RESERVE or (daily or 0) <= DAILY_RESERVE:
                return None
            response = client.fetch_state_boards(kid)
    except RuntimeError:
        pass
    if response and response.status_code == 429:
        return (now or _now()) + timedelta(seconds=min(604_800, max(60, response.retry_after or 0)))
    checked = now or _now()
    rows = None
    if response and response.status_code == 200 and response.body.get("ok") is not False and response.body.get("fresh") is not False:
        nested = obj(response.body.get("state"))
        returned_kid = response.body.get("kid", nested.get("kid"))
        if returned_kid is None or fid(returned_kid) == kid:
            rows = normalize_state_boards(response.body)
    # Retry unknown/malformed provider responses later, preserving the previous
    # state-wide snapshot and leaving the player's primary snapshot independent.
    delay = 86_400 if rows is not None else max(3_600, (response.retry_after or 0) if response else 0)
    next_attempt = (checked + timedelta(seconds=min(604_800, delay))).isoformat()
    with transaction(database_path) as db:
        db.execute(
            """INSERT INTO state_player_board_cache VALUES (?, ?, ?)
               ON CONFLICT(state_id) DO UPDATE SET
                 checked_at = COALESCE(excluded.checked_at, checked_at), next_attempt_at = excluded.next_attempt_at""",
            (kid, checked.isoformat() if rows is not None else None, next_attempt),
        )
        if rows is not None:
            db.execute("DELETE FROM state_player_board_rows WHERE state_id = ?", (kid,))
            db.executemany(
                "INSERT INTO state_player_board_rows VALUES (?, ?, ?, ?, ?)",
                ((kid, chief, key, json.dumps(value), standing) for chief, key, value, standing in rows),
            )
    return None
