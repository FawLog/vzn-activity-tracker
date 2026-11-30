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
        assert response.status_code == (201 if aid == primary else 409), response.text
    with transaction(settings.database_path) as db:
        db.execute("INSERT INTO events(id,alliance_id,event_type,occurred_on,status) VALUES ('legacy-host-event',?,'foundry','2026-11-24','draft')", (host,))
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


def test_managed_analytics_preserves_history_and_filters_conflicting_legacy_roster(authenticated_client, settings):
    from app.services import event_editor
    from app.services.event_editor import SessionCreate, SessionSave

    c = authenticated_client
    gid = c.post("/api/v1/onboarding/groups", json={
        "name": "History", "primary_alliance_name": "Main",
        "primary_alliance_tag": "MAIN", "primary_alliance_state_id": "1001",
    }).json()["id"]
    root = f"/api/v1/groups/{gid}"
    primary = c.get(root + "/alliances").json()["items"][0]["id"]
    host = c.post(root + "/alliances", json={
        "name": "Academy", "tag": "ACA", "state_id": "1001",
    }).json()["id"]
    for fid in ("visitor", "former", "academy", "unknown", "reviewed"):
        assert c.post(root + "/players", json={"fid": fid, "nickname": fid}).status_code == 201
    with transaction(settings.database_path) as db:
        for fid, home in (("visitor", primary), ("former", host), ("academy", host)):
            db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid=?", (home,gid,fid))
        for fid, home, end in (("visitor", primary, None), ("former", primary, "2026-11-26"), ("academy", host, None)):
            db.execute("""INSERT INTO player_primary_alliance_history
                (player_fid,group_id,alliance_id,effective_observed_at,ended_observed_at,source_type)
                VALUES (?,?,?,'2026-11-01',?,'manual')""",(fid,gid,home,end))
    eid = c.post(root + f"/alliances/{primary}/events", json={
        "event_type": "bear_trap", "occurred_on": "2026-11-24",
    }).json()["id"]
    session = event_editor.create_session(settings.database_path,gid,eid,SessionCreate(
        session_key="trap_3",started_at="2026-11-24T18:00:00Z",host_alliance_id=host))["sessions"][0]
    event_editor.save(settings.database_path,gid,eid,session["id"],SessionSave(
        revision=session["revision"],rows=[
            {"fid":fid,"nickname":fid,"attendance":"confirmed_present","metrics":{"damage":100}}
            for fid in ("visitor","former","academy","unknown","reviewed")
        ]))
    with transaction(settings.database_path) as db:
        # Simulate a historical published event and previously saved review evidence.
        db.execute("UPDATE events SET status='published' WHERE id=?",(eid,))
        # Include one erroneous
        # primary attribution for a known academy member. Never rewrite it.
        db.execute("INSERT INTO event_completion_reviews(event_id) VALUES (?)",(eid,))
        for fid in ("visitor","former","academy","reviewed"):
            db.execute("""INSERT INTO event_completion_roster
                (event_id,player_fid,nickname,home_alliance_id,roster_member,outcome)
                VALUES (?,?,?,?,1,'positive')""",(eid,fid,fid,primary))
    query = {"start":"2026-11-01","end":"2026-11-30"}
    response = c.get(root + "/analytics", params=query)
    assert response.status_code == 200,response.text
    report = response.json()
    assert {p["fid"] for p in report["players"]} == {"visitor","former","reviewed"}
    assert report["events"][0]["metrics"]["damage"]["total"] == "300"
    assert report["events"][0]["metrics"]["attendance"]["positive"] == 3
    assert c.get(root+"/players/reviewed").status_code == 200
    assert c.get(root+"/players/reviewed/activity",params=query).status_code == 200
    assert c.get(root+"/players/academy").status_code == 404
    assert c.get(root+"/players/unknown").status_code == 404
    assert {p["fid"] for p in c.get(root+"/players?affiliation=former").json()["items"]} == {"former","reviewed"}
    with transaction(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM event_session_roster WHERE session_id=?",(session["id"],)).fetchone()[0] == 5
        assert db.execute("SELECT home_alliance_id FROM event_completion_roster WHERE event_id=? AND player_fid='academy'",(eid,)).fetchone()[0] == primary
