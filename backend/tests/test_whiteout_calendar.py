import pytest

from app.database import connection
from app.services.whiteout_calendar import apply_foundry_snapshot


def test_imported_calendar_owns_windows_and_preserves_legion_work(authenticated_client, settings):
    client = authenticated_client
    group = client.post("/api/v1/onboarding/groups", json={
        "name": "Import pilot", "primary_alliance_name": "Pilot", "primary_alliance_tag": "PLT",
        "primary_alliance_state_id": "4284",
    }).json()["id"]
    root = f"/api/v1/groups/{group}/calendar"
    alliance = client.get(f"/api/v1/groups/{group}/alliances").json()["items"][0]["id"]
    manual = {"event_type": "foundry", "scope": "alliance", "alliance_id": alliance,
              "state_id": "4284", "starts_at": "2090-12-19", "precision": "date"}
    assert client.post(root, json=manual).status_code == 201
    url = root + "?start=2090-12-07&end=2090-12-21"
    assert client.get(url).json()["items"][0]["source"] == "manual"
    def snapshot(when, visible_rows=26):
        return {"state_id": 4284, "calendar_date": "2090-12-12", "visible_rows": visible_rows,
                "foundry": [{"name": "Foundry Battle", "when": when}] if when else []}
    first = snapshot("7 Dec 00:00 – 13 Dec 24:00")
    apply_foundry_snapshot(settings.database_path, group, first)
    assert client.post(root, json=manual).status_code == 409
    rows = client.get(url).json()["items"]
    assert len(rows) == 1
    row = rows[0]
    assert (row["source"], row["ends_at"], row["cycle_id"]) == ("whiteoutstats", "2090-12-14T00:00Z", None)
    card = root + "/whiteout/" + row["id"] + "/legions"
    plan = {"battle_date": "2090-12-13", "legion_1": "19:00", "legion_2": "14:00"}
    res = client.post(card, json=plan)
    assert res.status_code == 200, res.text
    cycle = res.json()["cycle_id"]
    assert client.post(card, json=plan).json() == {"cycle_id": cycle}
    workspace_url = root + "/cycles/" + cycle + "/workspace"
    workspace = client.get(workspace_url).json()
    started = client.post(workspace_url, json={"legion": "legion_1", "starts_at": "2090-12-13T19:00Z",
                                                "revisions": workspace["revisions"]})
    assert started.status_code == 200, started.text
    eid = started.json()["event_id"]
    sid = next(slot["session_id"] for slot in started.json()["slots"] if slot["key"] == "legion_1")
    editor = f"/api/v1/groups/{group}/events/{eid}"
    info = client.get(editor + "/editor").json()
    s = next(s for s in info["sessions"] if s["id"] == sid)
    assert client.post(f"/api/v1/groups/{group}/players", json={"fid": "import-pilot", "nickname": "Pilot"}).status_code == 201
    saved = client.put(editor + "/sessions/" + sid, json={
        "revision": s["revision"], "roster_complete": True, "attendance_complete": True,
        "rows": [{"fid": "import-pilot", "nickname": "Pilot", "eligibility": "confirmed",
                  "registration": "registered", "role": "main", "attendance": "confirmed_present",
                  "metrics": {"personal_points": 123}}],
    })
    assert saved.status_code == 200, saved.text
    before = client.get(workspace_url).json()
    before_editor = client.get(editor + "/editor").json()
    apply_foundry_snapshot(settings.database_path, group, first)
    apply_foundry_snapshot(settings.database_path, group, snapshot("7 Dec 00:00 – 14 Dec 24:00"))
    with pytest.raises(ValueError):
        apply_foundry_snapshot(settings.database_path, group, snapshot(None, 0))
    [row2] = client.get(url).json()["items"]
    assert (row2["id"], row2["cycle_id"], row2["ends_at"], row2["source_changed"]) == (
        row["id"], cycle, "2090-12-15T00:00Z", True)
    assert client.get(workspace_url).json() == before
    assert client.get(editor + "/editor").json() == before_editor
    apply_foundry_snapshot(settings.database_path, group, snapshot(None))
    assert client.get(url).json()["items"] == []
    with connection(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM calendar_cycles").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM calendar_occurrences").fetchone()[0] == 3


def test_import_matches_existing_cycle_and_never_switches_group(authenticated_client,settings):
    client=authenticated_client
    g=client.post("/api/v1/onboarding/groups",json={"name":"Legacy Foundry","primary_alliance_name":"Legacy",
        "primary_alliance_tag":"LGC","primary_alliance_state_id":"4284"}).json()["id"]
    root=f"/api/v1/groups/{g}"
    aid=client.get(root+"/alliances").json()["items"][0]["id"]
    fields={"event_type":"foundry","scope":"alliance","alliance_id":aid,"state_id":"4284","precision":"date"}
    old=client.post(root+"/calendar/cycles",json={"kind":"foundry","request_key":"whiteout-legacy-test-001",
        "phases":[{**fields,"starts_at":day,"phase":phase} for day,phase in [
        ("2090-12-07","Voting"),("2090-12-09","Registration"),("2090-12-11","Matchmaking"),("2090-12-13","Legion 1")]]})
    assert old.status_code==201,old.text
    cycle=old.json()["items"][0]["cycle_id"]
    data={"state_id":4284,"calendar_date":"2090-12-12","visible_rows":26,
        "foundry":[{"name":"Foundry Battle","when":"7 Dec 00:00 – 13 Dec 24:00"}]}
    with pytest.raises(ValueError,match="does not match"):
        apply_foundry_snapshot(settings.database_path,g,{**data,"state_id":4285})
    apply_foundry_snapshot(settings.database_path,g,data)
    result=client.get(root+"/calendar?start=2090-12-07&end=2090-12-21").json()
    assert [r["cycle_id"] for r in result["items"]]==[cycle]
    assert client.get(root+"/calendar/cycles/"+cycle).json()["items"]==old.json()["items"]
    with pytest.raises(ValueError,match="not newer"):
        apply_foundry_snapshot(settings.database_path,g,{**data,"calendar_date":"2090-12-11"})
