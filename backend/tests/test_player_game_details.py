from dataclasses import replace
from datetime import UTC, datetime, timedelta

from app import database
from app.services import player_game_details, records, whiteoutstats
from test_whiteoutstats import payload, setup_alliance, synced

NOW = datetime(2026, 12, 3, 10, tzinfo=UTC)
ProviderResponse = whiteoutstats.ProviderResponse


class Client:
    def __init__(self, response, *, minute=60, day=5000):
        self.response = response
        self.usage = ProviderResponse(200, {
            "ok": True, "minute": {"remaining": minute}, "daily": {"remaining": day},
        })
        self.calls = []
        self.usage_calls = 0
        self.max_ages = []

    def fetch_usage(self):
        self.usage_calls += 1
        return self.usage

    def fetch_player_details(self, fids, *, max_age=43_200):
        self.calls.append(fids)
        self.max_ages.append(max_age)
        return self.response


def entry(fid=101, **changes):
    return {
        "chief_id": fid, "fresh": True, "cached_at": NOW.isoformat(),
        "player": {
            "x": 120, "online": True, "kills": 8000, "last_login": NOW.isoformat(),
            "ranks": {"power_rank": 31, "kills_rank": 0, "furnace_rank": "4"},
            "chief_gear": {"hidden": False, "items": [{"name": "Helmet", "slot": "Headgear", "quality": 6, "tier": "Red T2", "star": 0, "strength_level": 5, "icon": "https://example.test/untrusted.png", "gems": [1]}]},
            "troops": [{"type": "infantry", "tier": 11, "fire_crystal_level": 5, "count": 16},
                       {"type": "lancer", "tier": 8, "fire_crystal_level": 0},
                       {"type": "marksman", "tier": 99}],
            "troops_checked_at": NOW.isoformat(),
        },
        **changes,
    }


def setup(settings):
    configured = replace(settings, whiteoutstats_api_key="test-key")
    gid, aid = setup_alliance(configured)
    assert synced(configured, gid, aid, payload()).status == "success"
    return configured, gid, aid


def test_cache_saves_only_allowlisted_fields_without_changing_roster(settings):
    settings, gid, _ = setup(settings)
    client = Client(ProviderResponse(200, {"ok": True, "players": [entry(), entry(999)]}))
    old = records.get_player(settings.database_path, gid, "101")
    assert player_game_details.sync_due(settings.database_path, client, NOW) is None
    assert client.calls == [["101"]]
    result = records.get_player(settings.database_path, gid, "101", game_details=True)
    details = result.pop("game_details")
    assert result == old
    assert details == {
        "source_observed_at": "2026-12-03T10:00:00.000000+00:00",
        "arena_heroes": [], "boards": [], "state_id": "1001",
        "ranks": {"power_rank": 31, "furnace_rank": 4},
        "troops": {"infantry": {"tier": 11, "fire_crystal_level": 5}, "lancer": {"tier": 8, "fire_crystal_level": 0}},
        "troops_checked_at": "2026-12-03T10:00:00.000000+00:00",
        "chief_gear": {"hidden": False, "items": [{"name": "Helmet", "slot": "cap", "rarity": "legendary", "tier": 2, "star": 0, "strength_level": 5}]},
    }
    player_game_details.sync_due(settings.database_path, client, NOW + timedelta(hours=23))
    assert client.usage_calls == 1
    assert records.get_player(settings.database_path, gid, "101") == old
    with database.connection(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM player_game_details").fetchone()[0] == 1


def test_old_pending_and_throttled_responses_do_not_overwrite_good_data(settings):
    settings, gid, _ = setup(settings)
    path = settings.database_path

    def details():
        return records.get_player(path, gid, "101", game_details=True)["game_details"]

    client = Client(ProviderResponse(200, {"players": [entry()]}))
    player_game_details.sync_due(path, client, NOW)
    old = details()
    day_two = NOW + timedelta(days=1)
    client.response = ProviderResponse(429, {}, 150)
    assert player_game_details.sync_due(path, client, day_two) == day_two + timedelta(seconds=150)
    assert details() == old
    client.response = ProviderResponse(200, {"players": [entry(fresh=False, retry_after=600)]})
    player_game_details.sync_due(path, client, day_two + timedelta(minutes=3))
    assert details() == old
    client.response = ProviderResponse(200, {"players": [entry(
        cached_at=(NOW - timedelta(hours=1)).isoformat(), chief_gear={"hidden": True},
    )]})
    player_game_details.sync_due(path, client, day_two + timedelta(hours=13))
    assert details() == old
    client.response = ProviderResponse(200, {"players": [entry(
        cached_at=(NOW + timedelta(days=2)).isoformat(), chief_gear={"hidden": True, "items": [{"name": "Do not expose"}]},
    )]})
    player_game_details.sync_due(path, client, day_two + timedelta(hours=38))
    assert details()["chief_gear"] == {"hidden": True, "items": []}


def test_only_active_primary_with_enabled_sync_gets_data_and_reserves_quota(settings):
    settings, gid, aid = setup(settings)
    path = settings.database_path
    second, _ = setup_alliance(settings, name="SECOND", state="2002", onboarding=False)
    with database.transaction(path) as db:
        db.execute("INSERT INTO player_group_profiles(player_fid,group_id,status,source_type) VALUES ('101',?,'unconfirmed','manual')", (second,))
        for i in range(102, 122):
            fid = str(i)
            db.execute("INSERT INTO players(fid,nickname) VALUES (?,?)", (fid, fid))
            db.execute(
                "INSERT INTO player_group_profiles(player_fid,group_id,status,primary_alliance_id,source_type) VALUES (?,?,'active',?,'whiteoutstats')",
                (fid, gid, aid),
            )
    limited = Client(ProviderResponse(200, {"players": [entry()]}), minute=21, day=502)
    player_game_details.sync_due(path, limited, NOW)
    assert limited.calls == [["101"]]
    assert records.get_player(path, second, "101", game_details=True)["game_details"] is None
    blocked = Client(ProviderResponse(200, {}), day=500)
    player_game_details.sync_due(path, blocked, NOW + timedelta(minutes=1))
    assert blocked.calls == []
    normal = Client(ProviderResponse(200, {}))
    player_game_details.sync_due(path, normal, NOW + timedelta(minutes=2))
    assert len(normal.calls[0]) == 10
    assert "101" not in normal.calls[0]
    with database.transaction(path) as db:
        db.execute("UPDATE alliance_sync_settings SET sync_enabled=0 WHERE alliance_id=?", (aid,))
    assert records.get_player(path, gid, "101", game_details=True)["game_details"] is None
    player_game_details.sync_due(path, normal, NOW + timedelta(days=2))
    assert len(normal.calls) == 1


def test_pending_player_gets_one_priority_follow_up_after_retry_after(settings):
    settings, gid, aid = setup(settings)
    path = settings.database_path
    # The first response comes back as a per-player stale snapshot.
    queued = Client(ProviderResponse(200, {
        "ok": True, "players": [entry(fresh=False, refresh="queued", retry_after=75)],
    }, retry_after=90))
    player_game_details.sync_due(path, queued, NOW)
    assert queued.calls == [["101"]]
    assert records.get_player(path, gid, "101", game_details=True)["game_details"] is None
    player_game_details.sync_due(path, queued, NOW + timedelta(seconds=89))
    assert queued.calls == [["101"]]

    # Recreate the client to exercise persisted priority, including when another
    # FID is due and the account only has enough headroom for one player.
    with database.transaction(path) as db:
        db.execute("INSERT INTO players(fid, nickname) VALUES ('100', 'New')")
        db.execute(
            "INSERT INTO player_group_profiles(player_fid,group_id,status,primary_alliance_id,source_type) VALUES ('100',?,'active',?,'whiteoutstats')",
            (gid, aid),
        )
    next_client = Client(ProviderResponse(200, {"ok": True, "players": [entry()]}), minute=21)
    player_game_details.sync_due(path, next_client, NOW + timedelta(seconds=90))
    assert next_client.calls == [["101"]]
    assert records.get_player(path, gid, "101", game_details=True)["game_details"]["ranks"]["power_rank"] == 31
    with database.connection(path) as db:
        assert tuple(db.execute("SELECT next_attempt_at, pending_retry FROM player_game_details WHERE player_fid='101'").fetchone()) == (
            (NOW + timedelta(days=1, seconds=90)).isoformat(), 0,
        )


def test_still_pending_after_fast_follow_up_reverts_to_normal_backoff(settings):
    settings, _, _ = setup(settings)
    path = settings.database_path
    client = Client(ProviderResponse(202, {"ok": False}, retry_after=15))
    player_game_details.sync_due(path, client, NOW)
    player_game_details.sync_due(path, client, NOW + timedelta(seconds=30))
    assert client.calls == [["101"]]
    client.response = ProviderResponse(200, {"ok": True, "pending": [{"chief_id": "101", "retry_after": 15}]})
    follow_up_at = NOW + timedelta(seconds=60)
    player_game_details.sync_due(path, client, follow_up_at)
    assert client.calls == [["101"], ["101"]]
    player_game_details.sync_due(path, client, follow_up_at + timedelta(minutes=5))
    assert client.calls == [["101"], ["101"]]
    with database.connection(path) as db:
        assert tuple(db.execute("SELECT next_attempt_at, pending_retry FROM player_game_details").fetchone()) == (
            (follow_up_at + timedelta(hours=12)).isoformat(), 0,
        )


def test_not_found_and_cooldown_do_not_get_a_fast_follow_up(settings):
    settings, _, _ = setup(settings)
    path = settings.database_path
    client = Client(ProviderResponse(200, {"ok": True, "not_found": [101]}))
    player_game_details.sync_due(path, client, NOW)
    player_game_details.sync_due(path, client, NOW + timedelta(minutes=1))
    assert client.calls == [["101"]]
    client.response = ProviderResponse(200, {
        "ok": True, "players": [entry(fresh=False, refresh="cooldown", retry_after=30)],
    })
    player_game_details.sync_due(path, client, NOW + timedelta(hours=12))
    player_game_details.sync_due(path, client, NOW + timedelta(hours=12, minutes=1))
    assert client.calls == [["101"], ["101"]]


def test_visible_gear_validates_slot_and_art_variant_and_preserves_legacy_fields(settings):
    settings, gid, _ = setup(settings)
    client = Client(ProviderResponse(200, {"players": [entry(chief_gear={"hidden": False, "items": [
        {"slot": "pocket_watch", "name": "Trail Watch", "quality": "4", "tier": "PurpleT1", "star": 3},
        {"slot": 4, "name": "Artisan Coat", "tier": "gold T3", "star": 2},
        {"slot": "ring", "name": "Engraved Ring", "quality_key": " BLUE ", "quality": 999, "t_level": 0},
        {"slot": "unrecognized", "name": "Mystery", "quality": 99, "tier": 2, "icon": "https://example.test/image.png"},
    ]})]}))
    player_game_details.sync_due(settings.database_path, client, NOW)
    gear = records.get_player(settings.database_path, gid, "101", game_details=True)["game_details"]["chief_gear"]
    assert [(item["slot"], item["rarity"], item["tier"]) for item in gear["items"]] == [
        ("watch", "epic", 1), ("coat", "mythic", 3), ("ring", "rare", 0), (None, None, 2),
    ]
    assert "icon" not in gear["items"][-1]


def test_manual_refresh_keeps_the_snapshot_until_new_data_and_cannot_bypass_quota(settings):
    settings, gid, aid = setup(settings)
    path = settings.database_path
    client = Client(ProviderResponse(200, {"players": [entry()]}))
    player_game_details.sync_due(path, client, NOW)
    old = records.get_player(path, gid, "101", game_details=True)
    press_at = NOW + timedelta(hours=4)
    other, _ = setup_alliance(settings, name="Other", state="2002", onboarding=False)
    assert player_game_details.queue_refresh(path, other, "101", press_at) is None
    queued = player_game_details.queue_refresh(path, gid, "101", press_at)
    assert queued["status"] == "queued"
    assert queued == player_game_details.queue_refresh(path, gid, "101", press_at + timedelta(seconds=5))
    assert records.get_player(path, gid, "101", game_details=True) == old
    blocked = Client(ProviderResponse(200, {}), day=500)
    player_game_details.sync_due(path, blocked, press_at)
    assert blocked.calls == []

    client.response = ProviderResponse(200, {"pending": [{"chief_id": 101, "retry_after": 120}]})
    player_game_details.sync_due(path, client, press_at)
    assert client.max_ages == [43_200, 3_600]
    player_game_details.sync_due(path, client, press_at + timedelta(seconds=119))
    assert len(client.calls) == 2

    checked = press_at + timedelta(seconds=120)
    client.response = ProviderResponse(200, {"players": [entry(cached_at=checked.isoformat())]})
    player_game_details.sync_due(path, client, checked)
    assert client.max_ages == [43_200, 3_600, 3_600]
    player = records.get_player(path, gid, "101", game_details=True, game_refresh=True)
    assert player["game_details"]["source_observed_at"] == checked.isoformat(timespec="microseconds")
    assert player["game_refresh"]["status"] == "updated"
    assert player_game_details.queue_refresh(path, gid, "101", checked) == {
        "status": "updated", "allowed_at": (press_at + timedelta(minutes=15)).isoformat(),
    }
    with database.transaction(path) as db:
        db.execute("UPDATE alliance_sync_settings SET sync_enabled=0 WHERE alliance_id=?", (aid,))
    assert player_game_details.queue_refresh(path, gid, "101", checked) is None


def test_manual_refresh_preserves_provider_cooldown(settings):
    settings, gid, _ = setup(settings)
    path = settings.database_path
    client = Client(ProviderResponse(200, {"players": [entry()]}))
    player_game_details.sync_due(path, client, NOW)
    press = NOW + timedelta(hours=4)
    player_game_details.queue_refresh(path, gid, "101", press)
    client.response = ProviderResponse(200, {"players": [entry(fresh=False, refresh="cooldown", retry_after=1800)]})
    player_game_details.sync_due(path, client, press)
    with database.connection(path) as db:
        assert player_game_details.read_refresh(db, gid, "101")["status"] == "unchanged"
    assert player_game_details.queue_refresh(path, gid, "101", press + timedelta(minutes=15))["status"] == "queued"
    player_game_details.sync_due(path, client, press + timedelta(minutes=29))
    assert len(client.calls) == 2
    player_game_details.sync_due(path, client, press + timedelta(minutes=30))
    assert len(client.calls) == 3


def test_manual_refresh_api_requires_owner_csrf_and_group_eligibility(settings, monkeypatch):
    from fastapi.testclient import TestClient
    from app.factory import create_app
    from app.services.sessions import configure_member_access

    settings, gid, _ = setup(settings)

    async def no_external_scheduler(_self):
        pass

    monkeypatch.setattr(whiteoutstats.WhiteoutStatsScheduler, "start", no_external_scheduler)
    member_password = "a separate member test password"
    configure_member_access(settings, gid, member_password)
    with TestClient(create_app(settings)) as client:
        profile = f"/api/v1/groups/{gid}/players/101"
        route = f"{profile}/game-refresh"

        def login(password):
            csrf = client.get("/api/v1/auth/csrf").json()["csrf_token"]
            response = client.post("/api/v1/auth/login", headers={"X-CSRF-Token": csrf}, json={"password": password})
            assert response.status_code == 200
            return {"X-CSRF-Token": response.json()["csrf_token"]}

        assert client.post(route).status_code == 401
        member_headers = login(member_password)
        assert client.post(route, headers=member_headers).status_code == 403
        assert "game_refresh" not in client.get(f"{profile}?game_details=true").json()
        client.cookies.clear()
        admin_headers = login("a sufficiently long test password")
        assert client.post(route).status_code == 403
        assert client.post(route.replace(gid, "wrong-group"), headers=admin_headers).status_code == 404
        assert client.get(f"{profile}?game_details=true").json()["game_refresh"]["status"] is None
        response = client.post(route, headers=admin_headers)
        assert response.status_code == 202
        assert response.json()["status"] == "queued"
        game = client.get(f"{profile}?game_details=true").json()
        assert game["game_details"] is None
        assert game["game_refresh"] == response.json()


def test_provider_chief_gear_slot_labels_match_distinct_local_artwork():
    row = entry()
    row["player"]["chief_gear"]["items"] = [
        {"slot": label, "name": name, "quality": 6, "tier": "Red T6"}
        for label, name in [
            ("Helmet", "Polaris Crown"), ("Charm", "Eternal Mark"), ("Chest", "Snowy Dawn"),
            ("Legs", "Meteor Trail"), ("Accessory", "Light Oath"), ("Weapon", "Majestic Radiance"),
        ]
    ]
    _, details = player_game_details._normalize(row)
    assert [item["slot"] for item in details["chief_gear"]["items"]] == [
        "cap", "watch", "coat", "pants", "ring", "weapon",
    ]
