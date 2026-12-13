from datetime import date

import pytest

from app.services.whiteout_state_calendar import normalize_snapshot


DAY = date(2026, 12, 12)


def snapshot(events, **extra):
    return {"state_id": 4284, "calendar_date": DAY.isoformat(), "event_count": len(events),
            "events": [{"name": name, "when": when} for name, when in events], **extra}


def test_complete_state_snapshot_normalizes_observed_formats_and_keeps_distinct_cycles():
    rows = normalize_snapshot(snapshot([
        ("Foundry Battle", "7 Dec 00:00 – 13 Dec 24:00"),
        ("Alliance Championship", "7 Dec 00:00 – 13 Dec 24:00"),
        ("Alliance Championship", "14 Dec 00:00 – 20 Dec 24:00"),
        ("Frostfire Mine", "15 Dec 2026 00:00 – 24:00"),
        ("Next game event", "31 Dec 2026 03:00 – 1 Jan 2027 01:00"),
        ("Bear Hunt", "15 Dec 00:00 – 16 Dec 24:00"),
    ]), expected_state=4284, expected_day=DAY)
    assert [(r.event_type, r.starts_at, r.ends_at) for r in rows] == [
        ("alliance_championship", "2026-12-07T00:00Z", "2026-12-14T00:00Z"),
        ("foundry", "2026-12-07T00:00Z", "2026-12-14T00:00Z"),
        ("alliance_championship", "2026-12-14T00:00Z", "2026-12-21T00:00Z"),
        ("game:frostfire-mine", "2026-12-15T00:00Z", "2026-12-16T00:00Z"),
        ("whiteout:next-game-event", "2026-12-31T03:00Z", "2027-01-01T01:00Z"),
    ]


def test_rejects_replayed_partial_and_conflicting_snapshots():
    data = snapshot([("Foundry Battle", "7 Dec 00:00 – 13 Dec 24:00")])
    for incomplete, day in ((data, date(2026, 12, 13)), ({**data, "event_count": 2}, DAY),
        (snapshot([]), DAY), ({**data,"state_id": 1}, DAY),
        (snapshot([("Foundry Battle", "7 Dec 00:00 – 13 Dec 24:00"),
                   ("Foundry Battle", "7 Dec 00:00 – 14 Dec 24:00")]), DAY)):
        with pytest.raises(ValueError):
            normalize_snapshot(incomplete, expected_state=4284, expected_day=day)


def test_snapshot_overlay_is_reversible_and_never_touches_manual_records(authenticated_client, settings):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client = authenticated_client
    group = client.post("/api/v1/onboarding/groups", json={
        "name": "State fixture", "primary_alliance_name": "Fixture", "primary_alliance_tag": "FIX",
        "primary_alliance_state_id": "4284",
    }).json()["id"]
    root = f"/api/v1/groups/{group}/calendar"
    alliance = client.get(f"/api/v1/groups/{group}/alliances").json()["items"][0]["id"]
    for row in [
        {"event_type": "game:lucky-wheel", "scope": "state", "starts_at": "2090-12-19", "precision": "date"},
        {"event_type": "game:icefire-warhymn-league", "scope": "alliance", "alliance_id": alliance,
         "starts_at": "2090-12-14", "precision": "date", "confidence": "estimated",
         "occurrence_count": 31, "interval_minutes": 2880, "rolling": True, "reject_existing": True},
        {"event_type": "bear_trap", "scope": "alliance", "alliance_id": alliance,
         "starts_at": "2090-12-20T14:00Z", "precision": "minute"},
    ]:
        response = client.post(root, json={**row, "state_id": "4284"})
        assert response.status_code == 201, response.text
    url = root + "?start=2090-12-14&end=2090-12-25"
    before = client.get(url).json()["items"]
    day = date(2090, 12, 14)
    data = {**snapshot([("Lucky Wheel", "16 Dec 00:00 – 17 Dec 24:00"),
                         ("Other State Event", "15 Dec 00:00 – 16 Dec 24:00")]), "calendar_date": str(day)}
    apply_state_snapshot(settings.database_path, group, state_id=4284, source_day=day, data=data)
    assert client.get(url).json()["items"] == before
    set_state_overlay(settings.database_path, group, state_id=4284, enabled=True)
    live = client.get(url).json()["items"]
    assert [(r["event_type"], r["source"]) for r in live] == [
        ("whiteout:other-state-event", "whiteoutstats"),
        ("game:lucky-wheel", "whiteoutstats"),
        ("bear_trap", "manual"),
    ]
    from datetime import datetime, timezone
    from app.services.calendar import renew_series
    legacy = next(r for r in before if r["event_type"] == "game:icefire-warhymn-league")
    assert renew_series(settings.database_path, legacy["series_id"], datetime(2091, 2, 1, tzinfo=timezone.utc)) == 0
    response = client.post(root, json={"event_type":"game:lucky-wheel", "scope":"alliance",
        "alliance_id":alliance, "state_id":"4284", "starts_at":"2090-12-21", "precision":"date"})
    assert response.status_code == 409, response.text
    apply_state_snapshot(settings.database_path, group, state_id=4284, source_day=day, data=data)
    assert client.get(url).json()["items"] == live
    set_state_overlay(settings.database_path, group, state_id=4284, enabled=False)
    assert client.get(url).json()["items"] == before


def test_shift_keeps_same_identity_and_retires_omitted_window(authenticated_client, settings):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client = authenticated_client
    group = client.post("/api/v1/onboarding/groups", json={
        "name": "Shift fixture", "primary_alliance_name": "Shift", "primary_alliance_tag": "SHI",
        "primary_alliance_state_id": "4284",
    }).json()["id"]
    url = f"/api/v1/groups/{group}/calendar?start=2090-12-13&end=2090-12-25"
    day1, day2 = date(2090, 12, 14), date(2090, 12, 15)
    for day, rows in [(day1, [("Frostfire Mine", "16 Dec 00:00 – 17 Dec 24:00"),
                             ("Lucky Wheel", "16 Dec 00:00 – 17 Dec 24:00")]),
                      (day2, [("Frostfire Mine", "17 Dec 00:00 – 18 Dec 24:00")])]:
        data = {**snapshot(rows),"calendar_date":str(day)}
        apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=day,data=data)
        if day == day1:
            set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
            saved = next(row for row in client.get(url).json()["items"] if row["event_type"]=="game:frostfire-mine")
    [shifted] = client.get(url).json()["items"]
    assert shifted["id"] == saved["id"]
    assert shifted["starts_at"] == "2090-12-17T00:00Z"


def test_real_state_4284_game_events_fixture():
    import json
    from pathlib import Path

    source = Path(__file__).parent / "fixtures" / "whiteout-state-4284-2026-12-12.json"
    rows = normalize_snapshot(json.loads(source.read_text()),expected_state=4284,expected_day=DAY)
    assert len(rows)==17
    assert sum(r.event_type=="alliance_championship" for r in rows)==2
    assert all(r.event_type!="bear_trap" for r in rows)


@pytest.mark.parametrize("event_type,source_name",[("canyon","Canyon Clash"),("foundry","Foundry Battle")])
def test_imported_battle_opens_native_legion_workspace(authenticated_client,settings,event_type,source_name):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client=authenticated_client
    group=client.post("/api/v1/onboarding/groups",json={"name":"State battle fixture","primary_alliance_name":"Test",
        "primary_alliance_tag":"STB","primary_alliance_state_id":"4284"}).json()["id"]
    root=f"/api/v1/groups/{group}/calendar"
    day=date(2090,12,14)
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=day,
        data={**snapshot([(source_name,"15 Dec 00:00 – 21 Dec 24:00")]),"calendar_date":str(day)})
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    url=root+"?start=2090-12-14&end=2090-12-25"
    [card]=client.get(url).json()["items"]
    response=client.post(f"{root}/whiteout/{card['id']}/legions",
        json={"battle_date":"2090-12-19","legion_1":"19:00","legion_2":"14:00"})
    assert response.status_code==200,response.text
    cycle=response.json()["cycle_id"]
    [same]=client.get(url).json()["items"]
    assert same["id"]==card["id"] and same["cycle_id"]==cycle
    work=client.get(f"{root}/cycles/{cycle}/workspace")
    assert work.status_code==200,work.text
    before=work.json()
    new_day=date(2090,12,15)
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=new_day,
        data={**snapshot([(source_name,"16 Dec 00:00 – 22 Dec 24:00")]),"calendar_date":str(new_day)})
    [changed]=client.get(url).json()["items"]
    assert changed["id"]==card["id"] and changed["cycle_id"]==cycle and changed["source_changed"]
    assert client.get(f"{root}/cycles/{cycle}/workspace").json()==before


def test_battle_snapshot_automatically_keeps_unambiguous_existing_legion_plan(authenticated_client,settings):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client=authenticated_client
    group=client.post("/api/v1/onboarding/groups",json={"name":"Legacy fixture","primary_alliance_name":"Test",
        "primary_alliance_tag":"STB","primary_alliance_state_id":"4284"}).json()["id"]
    aid=client.get(f"/api/v1/groups/{group}/alliances").json()["items"][0]["id"]
    root=f"/api/v1/groups/{group}/calendar"
    fields={"event_type":"canyon","scope":"alliance","alliance_id":aid,"state_id":"4284","precision":"date"}
    old=client.post(root+"/cycles",json={"kind":"canyon","request_key":"whiteout-state-legacy-test",
        "phases":[{**fields,"starts_at":day,"phase":phase} for day,phase in [
        ("2090-12-15","Voting"),("2090-12-16","Registration"),("2090-12-17","Matchmaking"),("2090-12-20","Legion 1")]]})
    assert old.status_code==201,old.text
    cycle=old.json()["items"][0]["cycle_id"]
    day=date(2090,12,14)
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=day,
        data={**snapshot([("Canyon Clash","15 Dec 00:00 – 21 Dec 24:00")]),"calendar_date":str(day)})
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    [card]=client.get(root+"?start=2090-12-14&end=2090-12-25").json()["items"]
    assert card["cycle_id"]==cycle
    assert client.get(root+"/cycles/"+cycle).json()["items"]==old.json()["items"]


def test_championship_uses_existing_occurrence_without_a_duplicate_card(authenticated_client,settings):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client=authenticated_client
    group=client.post("/api/v1/onboarding/groups",json={"name":"Championship fixture","primary_alliance_name":"Test",
        "primary_alliance_tag":"STB","primary_alliance_state_id":"4284"}).json()["id"]
    aid=client.get(f"/api/v1/groups/{group}/alliances").json()["items"][0]["id"]
    root=f"/api/v1/groups/{group}/calendar"
    legacy=client.post(root,json={"event_type":"alliance_championship","scope":"alliance","alliance_id":aid,"state_id":"4284",
              "precision":"date","starts_at":"2090-12-15"})
    assert legacy.status_code==201,legacy.text
    oid=legacy.json()["items"][0]["id"]
    day=date(2090,12,14)
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=day,
        data={**snapshot([("Alliance Championship","15 Dec 00:00 – 21 Dec 24:00")]),"calendar_date":str(day)})
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    [card]=client.get(root+"?start=2090-12-14&end=2090-12-25").json()["items"]
    assert card["source"]=="whiteoutstats" and card["native_occurrence_id"]==oid
    assert client.get(root+"/"+oid+"/workspace").status_code==200


def test_new_championship_workspace_is_group_scoped_and_idempotent(authenticated_client,settings):
    from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay

    client=authenticated_client
    group=client.post("/api/v1/onboarding/groups",json={"name":"New championship","primary_alliance_name":"Test",
        "primary_alliance_tag":"STB","primary_alliance_state_id":"4284"}).json()["id"]
    root=f"/api/v1/groups/{group}/calendar"
    day=date(2090,12,14)
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=day,
        data={**snapshot([("Alliance Championship","15 Dec 00:00 – 21 Dec 24:00")]),"calendar_date":str(day)})
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    url=root+"?start=2090-12-14&end=2090-12-25"
    [card]=client.get(url).json()["items"]
    res=client.post(f"{root}/whiteout/{card['id']}/workspace")
    assert res.status_code==200,res.text
    oid=res.json()["occurrence_id"]
    assert client.post(f"{root}/whiteout/{card['id']}/workspace").json()=={"occurrence_id":oid}
    [after]=client.get(url).json()["items"]
    assert after["native_occurrence_id"]==oid
    assert client.get(root+"/"+oid+"/workspace").status_code==200
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=False)
    assert client.post(f"{root}/whiteout/{card['id']}/workspace").status_code==404
