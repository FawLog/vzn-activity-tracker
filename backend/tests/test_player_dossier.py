from datetime import timedelta

from app.services import records, state_player_boards, whiteoutstats
from test_player_game_details import Client, NOW, entry, setup

ProviderResponse = whiteoutstats.ProviderResponse


class StateClient(Client):
    def fetch_state_boards(self, state_id):
        self.calls.append(state_id)
        return self.response


def dossier_entry():
    e = entry()
    e["player"].update({
        "kid": 1001,
        "ranks": {
            "power_rank": 31, "furnace_rank": 4,
            "migrant_score": 1431848, "migrant_rank": 2, "labyrinth": 1398, "labyrinth_rank": 5,
            "leaderboards": [
                {"name":"Gear Forge", "value":100239, "state_rank":4},
                {"name":"Pet Power", "value":16000000, "state_rank":9},
                {"name":"Personal Power", "value":360900000, "state_rank":31},
                {"name":"New challenge", "value":"40-3", "state_rank":2},
            ],
        },
        "heroes": [
            {"id":20, "name":"Logan", "position":2, "level":80},
            {"id":13, "name":"Jeronimo", "position":1, "level":80, "stars":5, "power":1000000,
             "icon":"https://example.test/portrait.png", "exclusive_gear_level":10,
             "skill_levels":[{"id":"501","level":5}, {"id":"<unsafe>","level":8}],
             "gear":[{"slot":"helmet","name":"Goggles","troop":"infantry","quality":"epic",
                      "enhancement_level":0,"refine_level":4,"red":False,"icon":"https://example.test/gear.png"}],
             "exclusive_gear":{"name":"Dawnbreak","level":10,"atk_ratio":1.5,
                               "slg_attr":[{"label":"Attack","value":2.5}]}},
        ],
    })
    return e


def test_dossier_normalizes_visible_fields_without_affecting_activity(settings):
    from app.services.player_game_details import sync_due
    settings,gid,_ = setup(settings)
    client = Client(ProviderResponse(200, {"ok":True,"players":[dossier_entry()]}))
    sync_due(settings.database_path,client,NOW)
    details = records.get_player(settings.database_path,gid,"101",game_details=True)["game_details"]
    assert details["state_id"] == "1001"
    boards = {b["key"]: b for b in details["boards"]}
    assert boards["migrant_score"]["value"] == 1431848
    assert boards["labyrinth"]["rank"] == 5
    assert boards["gear_forge"]["value"] == "24-9"
    assert boards["other:new challenge"]["label"] == "New challenge"
    assert [h["name"] for h in details["arena_heroes"]] == ["Jeronimo","Logan"]
    hero = details["arena_heroes"][0]
    assert hero["exclusive_gear"]["attributes"] == [{"label":"Attack","value":2.5}]
    assert hero["gear"][0]["enhancement_level"] == 0
    assert hero["skills"] == [{"id":"501","level":5,"name":None}]
    assert "example.test" not in str(details)
    assert "game_details" not in records.get_player(settings.database_path,gid,"101")


def test_state_boards_use_chief_id_and_player_value_wins(settings):
    from app.services.player_game_details import sync_due
    settings,gid,_ = setup(settings)
    path = settings.database_path
    sync_due(path,Client(ProviderResponse(200, {"players":[dossier_entry()]})),NOW)
    client = StateClient(ProviderResponse(200, {"ok":True,"kid":1001,"boards":{
        "9":{"rows":[{"chief_id":301,"uid":101,"score":999},{"chief_id":101,"score":192800000}]},
        "16":{"rows":[{"chief_id":101,"score":6,"rank":10}]},
        "29":{"rows":[{"uid":101,"score":70}]},
        "21":{"rows":[{"chief_id":101,"score":"40-3","rank":2}]},
    }}))
    state_player_boards.sync_due_state_boards(path,client,NOW)
    assert client.calls == ["1001"]
    details = records.get_player(path,gid,"101",game_details=True)["game_details"]
    boards = {b["key"]: b for b in details["boards"]}
    assert boards["troop_power"]["rank"] == 2
    assert boards["troop_power"]["value"] == 192800000
    assert boards["land_of_heroes"]["value"] == "40-3"
    assert boards["troop_power"]["state_board_checked_at"] == NOW.isoformat()
    assert boards["pet_power"]["value"] == 16000000
    assert "master_power" not in boards  # UID is not a FID; lack of evidence isn't a zero.
    state_player_boards.sync_due_state_boards(path,client,NOW + timedelta(hours=23))
    assert client.calls == ["1001"]


def test_state_boards_respect_quota_and_preserve_good_cache_on_pending(settings):
    from app.services.player_game_details import sync_due
    settings,gid,_ = setup(settings)
    path = settings.database_path
    sync_due(path,Client(ProviderResponse(200,{"players":[dossier_entry()]})),NOW)
    limited = StateClient(ProviderResponse(200,{}), day=500)
    state_player_boards.sync_due_state_boards(path,limited,NOW)
    assert not limited.calls
    client = StateClient(ProviderResponse(200,{"boards":[{"key":"building_power","rows":[{"chief_id":"101","score":81}]}]}))
    state_player_boards.sync_due_state_boards(path,client,NOW)
    client.response = ProviderResponse(429,{},180)
    assert state_player_boards.sync_due_state_boards(path,client,NOW+timedelta(days=1)) == NOW+timedelta(days=1,seconds=180)
    client.response = ProviderResponse(200,{"fresh":False,"boards":[]})
    state_player_boards.sync_due_state_boards(path,client,NOW+timedelta(days=1,seconds=180))
    details = records.get_player(path,gid,"101",game_details=True)["game_details"]
    assert next(b for b in details["boards"] if b["key"]=="building_power")["value"] == 81


def test_client_keeps_heroes_in_the_same_batch_and_uses_documented_state_endpoint(settings, monkeypatch):
    paths = []
    client = whiteoutstats.WhiteoutStatsClient(settings)
    monkeypatch.setattr(client, "_get", lambda path: paths.append(path))
    client.fetch_player_details(["101","102"])
    client.fetch_state_boards("1001")
    assert paths == [
        "/players?ids=101%2C102&include=base%2Cheroes%2Cranks%2Cchief_gear%2Ctroops&max_age=43200",
        "/states/1001/ranks?limit=100",
    ]


def test_equipment_preserves_catalog_selectors_without_remote_image_urls():
    from app.services.player_dossier import normalize_arena_heroes

    hero, = normalize_arena_heroes([{"name": "Jeronimo", "gear": [{
        "name": "Warden Goggles", "eid": 1011401, "sid": 1, "quality": 4,
        "quality_key": "epic", "quality_label": "Epic Gear", "troop": 1,
        "enhancement_level": 0, "icon": "https://example.test/gear.png",
    }]}])
    assert hero["gear"] == [{
        "name": "Warden Goggles", "eid": "1011401", "sid": 1, "slot": None,
        "quality": "Epic Gear", "quality_key": "epic", "troop": "1",
        "red": False, "enhancement_level": 0,
    }]
