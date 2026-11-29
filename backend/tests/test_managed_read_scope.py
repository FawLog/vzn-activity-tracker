"""Stage 2 managed read contracts; legacy technical queries remain available."""
from app.database import transaction


def test_managed_roster_overview_and_profiles(authenticated_client, settings):
    c = authenticated_client
    group = c.post("/api/v1/onboarding/groups", json={
        "name": "Managed", "primary_alliance_name": "Main",
        "primary_alliance_tag": "MAIN", "primary_alliance_state_id": "1001",
    }).json()
    gid = group["id"]
    root = f"/api/v1/groups/{gid}"
    primary = c.get(root + "/alliances").json()["items"][0]["id"]
    host = c.post(root + "/alliances", json={
        "name": "Academy", "tag": "ACA", "state_id": "1001",
    }).json()["id"]
    for fid in ("current", "temporary", "former", "academy", "unknown", "archived"):
        assert c.post(root + "/players", json={"fid": fid, "nickname": fid}).status_code == 201
    with transaction(settings.database_path) as db:
        for fid, home, status in (
            ("current", primary, "active"), ("temporary", primary, "active"),
            ("former", host, "active"), ("academy", host, "active"),
            ("archived", primary, "archived"),
        ):
            db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status=? WHERE group_id=? AND player_fid=?",
                       (home, status, gid, fid))
        db.execute("""INSERT INTO player_primary_alliance_history
            (player_fid,group_id,alliance_id,effective_observed_at,ended_observed_at,source_type)
            VALUES ('former',?,?, '2026-01-01','2026-11-01','manual')""", (gid, primary))
        db.execute("""INSERT INTO player_membership_observations
            (player_fid,group_id,alliance_id,observed_at,source_type)
            VALUES ('temporary',?,?, '2026-11-27','manual')""", (gid, host))
    for mode, expected in (
        ("current", {"current", "temporary"}),
        ("former", {"former", "archived"}),
        ("tracked", {"current", "temporary", "former", "archived"}),
    ):
        response = c.get(root + "/players", params={"affiliation": mode})
        assert response.status_code == 200, response.text
        assert {x["fid"] for x in response.json()["items"]} == expected
        assert response.json()["total"] == len(expected)
    assert c.get(root + "/players?affiliation=tracked&q=former").json()["total"] == 1
    assert c.get(root + "/players?affiliation=tracked&limit=1").json()["total"] == 4
    assert c.get(root + "/players", params={"affiliation": "tracked", "alliance_id": host}).status_code == 404
    assert c.get(root + "/players/former?managed=true").status_code == 200
    assert c.get(root + "/players/academy?managed=true").status_code == 404
    assert c.get(root + "/players/unknown?managed=true").status_code == 404
    assert c.get(root + "/players?affiliation=all&technical=true").json()["total"] == 6
    assert c.get(root + "/players?affiliation=all").json()["total"] == 4
    assert c.get(root + "/players").json()["total"] == 2
    assert c.get(root + "/players/academy?managed=false").status_code == 404
    assert c.get(root + "/players/academy?technical=true").status_code == 200
    for aid in (primary, host):
        response = c.post(root + f"/alliances/{aid}/events", json={
            "event_type": "foundry", "occurred_on": "2026-11-24", "status": "draft",
        })
        assert response.status_code == 201, response.text
    overview = c.get(root + "/overview?managed=true").json()
    assert overview["players"] == 2
    assert overview["events"] == 1 and overview["published_events"] == 0
    assert [e["alliance_id"] for e in overview["recent_events"]] == [primary]
    assert c.get(root + "/overview", params={"managed": "true", "alliance_id": host}).status_code == 404
    with transaction(settings.database_path) as db:
        db.execute("UPDATE events SET status='published' WHERE alliance_id IN (?,?)", (primary, host))
    query = {"managed": "true", "start": "2026-11-01", "end": "2026-11-30"}
    report = c.get(root + "/analytics", params=query)
    assert report.status_code == 200, report.text
    assert report.json()["alliance_id"] == primary
    assert report.json()["published_events"] == 1
    assert {p["fid"] for p in report.json()["players"]} == {"current", "temporary"}
    assert c.get(root + "/analytics", params={**query, "alliance_id": host}).status_code == 422
    assert c.get(root + "/analytics", params={**query, "managed": "false"}).json()["published_events"] == 1
    assert c.get(root + f"/alliances/{host}/analytics", params=query).status_code == 422
    assert c.get(root + "/players/academy/activity", params=query).status_code == 404
    assert c.get(root + "/players/former/activity", params=query).status_code == 200
