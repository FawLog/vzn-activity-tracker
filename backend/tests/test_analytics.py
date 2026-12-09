from publication_helpers import publish_saved
import pytest
from datetime import date
from app.services import analytics, event_editor
from app.services.event_editor import SessionCreate, SessionSave
from test_api import create_onboarded_group

def test_published_analytics_scope_and_bear_cycles(authenticated_client,settings):
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    aid=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("present","absent","partial","unknown"):
        assert c.post(f"/api/v1/groups/{gid}/players",json={"fid":fid,"nickname":fid}).status_code==201
    root=f"/api/v1/groups/{gid}/alliances/{aid}"
    eid=c.post(root+"/events",json={"event_type":"bear_trap","occurred_on":"2026-11-25"}).json()["id"]
    for key in ("trap_1","trap_2"):
        session=event_editor.create_session(settings.database_path,gid,eid,SessionCreate(session_key=key,started_at="2026-11-25T18:00:00Z"))
        sid=next(s["id"] for s in session["sessions"] if s["session_key"]==key)
        rows=[{"fid":"present","nickname":"present","eligibility":"confirmed","attendance":"confirmed_present","metrics":{"damage":4500000000}},
              {"fid":"absent","nickname":"absent","eligibility":"confirmed","attendance":"confirmed_absent"},
              {"fid":"unknown","nickname":"unknown","eligibility":"unknown"}]
        if key=="trap_1":
            rows.append({"fid":"partial","nickname":"partial","eligibility":"confirmed","attendance":"confirmed_absent"})
        event_editor.save(settings.database_path,gid,eid,sid,SessionSave(revision=0,roster_complete=True,attendance_complete=True,rows=rows))
    url=root+"/analytics?start=2026-11-01&end=2026-11-30"
    from app.database import transaction
    with transaction(settings.database_path) as db:
        for fid in ("present","absent","partial","unknown"):
            db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,?,?,?,?)",(fid,gid,aid,"2026-11-01T00:00:00Z","manual"))
    assert c.get(url).json()["published_events"]==0
    # Historical pre-review Bear data must remain readable after retiring the old API.
    with transaction(settings.database_path) as db:
        db.execute("UPDATE events SET status='published',bear_cycle_complete=1 WHERE id=?",(eid,))
    published=event_editor.read(settings.database_path,gid,eid)
    assert published["bear_cycle_complete"] is True
    r=c.get(url)
    assert r.status_code==200,r.text
    result=r.json()
    assert result["events"][0]["metrics"]["attendance"]=={"positive":1,"negative":1,"excused":0,"unknown":2,"known":2,"eligible_unknown":2,"rate":50.0}
    assert result["events"][0]["metrics"]["damage"]["total"]=="9000000000"
    assert result["events"][0]["activity_cells"]=={"present":"positive","absent":"negative","partial":"unknown","unknown":"unknown"}
    p=c.get(f"/api/v1/groups/{gid}/players/present/activity?start=2026-11-01&end=2026-11-30").json()
    assert len(p["players"][0]["history"])==1
    assert p["players"][0]["metrics"]["bear_trap"]["attendance"]["positive"]==1
    assert c.get(root+"/analytics?start=2025-01-01&end=2026-11-30").status_code==422
    assert c.get(f"/api/v1/groups/other/alliances/{aid}/analytics?start=2026-11-01&end=2026-11-30").status_code==404
    event_editor.manage_event(settings.database_path,gid,eid,"unpublish",True)
    assert event_editor.read(settings.database_path,gid,eid)["bear_cycle_complete"] is False
    assert c.get(url).json()["published_events"]==0
    assert publish_saved(c,f"/api/v1/groups/{gid}/events/{eid}",allow_downgrade=True).status_code==200
    assert c.get(url).json()["events"][0]["metrics"]["attendance"]["negative"]==0

def test_known_registration_and_substitute_reliability():
    session={"roster_complete":True,"registration_complete":True,"attendance_complete":True}
    row={"eligibility":"unknown","registration":"registered","attendance":"unknown"}
    assert analytics.registration(row,session)=="positive"
    assert analytics.attendance(row,session)=="unknown"
    row.update(eligibility="confirmed",attendance="confirmed_absent")
    e={"sessions":[{"registration_outcome":analytics.registration(row,session),"attendance_outcome":analytics.attendance(row,session),"role":"substitute","metrics":{}}]}
    result=analytics.aggregate([e],"foundry")
    assert result["no_shows"]==1
    assert result["reliability"]["rate"]==0
    assert result["personal_points"]["total"] is None
    assert analytics.counts([])["rate"] is None

def test_unauthenticated_analytics(client):
    assert client.get("/api/v1/groups/g/alliances/a/analytics?start=2026-11-01&end=2026-11-30").status_code==401


def test_academy_host_and_incomplete_cycle(authenticated_client,settings):
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    aid=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    academy=c.post(f"/api/v1/groups/{gid}/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    assert c.post(f"/api/v1/groups/{gid}/players",json={"fid":"visitor","nickname":"Visitor"}).status_code==201
    from app.database import transaction
    with transaction(settings.database_path) as db:
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,?,?,?,?)",("visitor",gid,aid,"2026-11-01T00:00:00Z","manual"))
    root=f"/api/v1/groups/{gid}/alliances/{aid}"
    eid=c.post(root+"/events",json={"event_type":"bear_trap","occurred_on":"2026-11-25"}).json()["id"]
    s=event_editor.create_session(settings.database_path,gid,eid,SessionCreate(session_key="trap_3",started_at="2026-11-25T18:00:00Z",host_alliance_id=academy))["sessions"][0]
    assert s["host_alliance_id"]==academy
    event_editor.save(settings.database_path,gid,eid,s["id"],SessionSave(revision=0,rows=[{"fid":"visitor","nickname":"Visitor","attendance":"confirmed_present","metrics":{"damage":100}}]))
    assert publish_saved(c,f"/api/v1/groups/{gid}/events/{eid}").status_code==200
    report=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()
    assert report["events"][0]["metrics"]["attendance"]["positive"]==1
    assert report["events"][0]["evidence"][0]["host_alliance_id"]==academy
    assert analytics.bear_cycle([{"session_key":"trap_1","attendance_outcome":"negative"}],["trap_1"],False)=="unknown"
    assert analytics.bear_cycle([{"session_key":"trap_1","attendance_outcome":"negative"}],["trap_1","trap_3"],True)=="unknown"


def test_overall_contribution_is_per_event_and_preserves_zero(authenticated_client, settings):
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    aid=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("zero","scorer","missing"):
        assert c.post(f"/api/v1/groups/{gid}/players",json={"fid":fid,"nickname":fid}).status_code==201
    root=f"/api/v1/groups/{gid}/alliances/{aid}"
    eid=c.post(root+"/events",json={"event_type":"alliance_mobilization","occurred_on":"2026-11-25"}).json()["id"]
    path=settings.database_path
    from app.database import transaction
    with transaction(path) as db:
        for fid in ("zero", "scorer", "missing"):
            db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,?,?,?,?)", (fid,gid,aid,"2026-11-01T00:00:00Z","manual"))
    s=event_editor.read(path,gid,eid)["sessions"][0]
    event_editor.save(path,gid,eid,s["id"],SessionSave(revision=s["revision"],rows=[
        {"fid":"zero","nickname":"zero","metrics":{"points":0}},
        {"fid":"scorer","nickname":"scorer","metrics":{"points":100}},
        {"fid":"missing","nickname":"missing"}]))
    url=root+"/analytics?start=2026-11-01&end=2026-11-30"
    assert c.get(url).json()["events"]==[]
    assert publish_saved(c,f"/api/v1/groups/{gid}/events/{eid}").status_code==200
    event=c.get(url).json()["events"][0]
    assert event["contribution_points"]=={"zero":"0","scorer":"100"}
    assert event["contribution_complete"] is False


def test_analytics_avatar_is_group_scoped_and_optional(authenticated_client, settings):
    from app.database import transaction
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    aid = c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("avatar-player", "no-avatar"):
        assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":fid,"nickname":fid}).status_code == 201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET status='active',primary_alliance_id=? WHERE group_id=?", (aid,gid))
        db.execute("""INSERT INTO player_whiteoutstats_profiles(player_fid,group_id,avatar_url,observed_at,received_at)
                      VALUES (?,?,?,?,?)""",("avatar-player",gid,"https://gof-format-avatar.akamaized.net/avatar.png","2026-11-25T00:00:00Z","2026-11-25T00:00:00Z"))
    report=c.get(f"/api/v1/groups/{gid}/alliances/{aid}/analytics?start=2026-11-01&end=2026-11-30")
    assert report.status_code==200,report.text
    avatars={p["fid"]:p["avatar_url"] for p in report.json()["players"]}
    assert avatars=={"avatar-player":"https://gof-formal-avatar.akamaized.net/avatar.png","no-avatar":None}



def test_managed_championship_keeps_saved_registration_before_membership_history(authenticated_client, settings):
    from app.database import transaction
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    aid = c.get(root+"/alliances").json()["items"][0]["id"]
    academy = c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    day = "2026-11-23"
    players = ("late","same-day","historical","former","missing","academy","transferred","technical","no-row")
    for fid in players:
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code == 201
    with transaction(settings.database_path) as db:
        for fid in players:
            if fid == "technical":
                continue
            home = academy if fid in ("academy","former") else aid
            db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid=?",(home,gid,fid))
        for fid,home,start,end in (
            ("late",aid,"2026-11-24",None),
            ("same-day",aid,"2026-11-23",None),
            ("historical",aid,"2026-11-01",None),
            ("former",aid,"2026-10-01","2026-11-01"),
            ("former",academy,"2026-11-25",None),
            ("academy",academy,"2026-11-01",None),
            ("transferred",academy,"2026-11-01","2026-11-25"),
            ("transferred",aid,"2026-11-25",None),
        ):
            db.execute("""INSERT INTO player_primary_alliance_history
                (player_fid,group_id,alliance_id,effective_observed_at,ended_observed_at,source_type)
                VALUES (?,?,?,?,?,'manual')""",(fid,gid,home,start,end))
    event = c.post(root+f"/alliances/{aid}/events",json={"event_type":"alliance_championship","occurred_on":day})
    assert event.status_code == 201,event.text
    eroot = root+"/events/"+event.json()["id"]
    session = c.get(eroot+"/editor").json()["sessions"][0]
    rows = [{"fid":fid,"nickname":fid,"registration":"unknown" if fid=="missing" else "registered"}
            for fid in players if fid != "no-row"]
    saved = c.put(eroot+"/sessions/"+session["id"],json={"revision":session["revision"],"rows":rows})
    assert saved.status_code == 200,saved.text
    query = {"start":day,"end":day}
    assert c.get(root+"/analytics",params=query).json()["events"] == []
    assert publish_saved(c,eroot).status_code == 200
    before = c.get(eroot+"/editor").json()
    assert before["completion"] == []
    assert len(before["sessions"][0]["rows"]) == 8
    for url in (root+"/analytics",root+f"/alliances/{aid}/analytics"):
        result = c.get(url,params=query)
        assert result.status_code == 200,result.text
        data = result.json()
        event = data["events"][0]
        assert event["activity_cells"] == {"late":"positive","same-day":"positive","historical":"positive","former":"positive","missing":"unknown"}
        assert event["metrics"]["registration"] == {"positive":4,"negative":0,"excused":0,"unknown":1,"known":4,"eligible_unknown":1,"rate":100.0}
        metrics = {p["fid"]:p["metrics"]["alliance_championship"]["registration"] for p in data["players"]}
        assert metrics["late"]["positive"] == metrics["same-day"]["positive"] == metrics["former"]["positive"] == 1
        assert metrics["no-row"]["known"] == metrics["transferred"]["known"] == 0
        assert metrics["missing"]["unknown"] == 1
        assert "academy" not in metrics and "technical" not in metrics
    history = c.get(root+"/players/late/activity",params=query).json()["players"][0]["history"]
    assert len(history) == 1 and history[0]["home_alliance_id"] is None
    assert history[0]["sessions"][0]["registration_outcome"] == "positive"
    assert c.get(root+"/players/technical/activity",params=query).status_code == 404
    assert c.get(eroot+"/editor").json() == before
    # History, overview and the member projection use the same event population.
    listed = c.get(root+f"/alliances/{aid}/events").json()["items"][0]
    recent = c.get(root+"/overview").json()["recent_events"][0]
    assert listed["participant_count"] == recent["participant_count"] == 4
    from fastapi.testclient import TestClient
    from test_member_access import MEMBER_PASSWORD, sign_in
    assert c.put("/api/v1/admin/member-access",json={"group_id":gid,"password":MEMBER_PASSWORD}).status_code==200
    with TestClient(c.app) as member:
        assert sign_in(member,MEMBER_PASSWORD).status_code==200
        assert {r["fid"] for r in member.get(eroot+"/editor").json()["sessions"][0]["rows"]} == {"late","same-day","historical","former","missing"}
        assert member.get(root+"/overview").json()["recent_events"][0]["participant_count"]==4
        assert member.get(root+f"/alliances/{aid}/events").json()["items"][0]["participant_count"]==4
    # The same missing-home player must not enter cross-host Bear analytics.
    bear = c.post(root+f"/alliances/{aid}/events",json={"event_type":"bear_trap","occurred_on":day}).json()["id"]
    trap = event_editor.create_session(settings.database_path,gid,bear,SessionCreate(
        session_key="trap_1",started_at=day+"T18:00:00Z",host_alliance_id=academy))["sessions"][0]
    event_editor.save(settings.database_path,gid,bear,trap["id"],SessionSave(revision=trap["revision"],rows=[
        {"fid":fid,"nickname":fid,"attendance":"confirmed_present","metrics":{"damage":100}}
        for fid in ("late","historical","academy")]))
    assert publish_saved(c,root+"/events/"+bear).status_code==200
    result = c.get(root+"/analytics",params=query).json()
    bear_report = next(e for e in result["events"] if e["event_type"]=="bear_trap")
    assert bear_report["activity_cells"] == {"historical":"positive"}
    assert bear_report["metrics"]["damage"]["total"] == "100"


def test_managed_championship_verified_non_registration_requires_complete_evidence(authenticated_client, settings):
    from app.database import transaction
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    aid = c.get(root+"/alliances").json()["items"][0]["id"]
    for fid in ("registered","not-registered","excused"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code == 201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=?",(aid,gid))
    eid = c.post(root+f"/alliances/{aid}/events",json={"event_type":"alliance_championship","occurred_on":"2026-11-23"}).json()["id"]
    eroot = root+"/events/"+eid
    s = c.get(eroot+"/editor").json()["sessions"][0]
    rows = [
        {"fid":"registered","nickname":"registered","registration":"registered","eligibility":"confirmed"},
        {"fid":"not-registered","nickname":"not-registered","registration":"not_registered","eligibility":"confirmed"},
        {"fid":"excused","nickname":"excused","registration":"excused","eligibility":"no_duty"},
    ]
    assert c.put(eroot+"/sessions/"+s["id"],json={"revision":s["revision"],"rows":rows}).status_code == 409
    assert c.put(eroot+"/sessions/"+s["id"],json={"revision":s["revision"],"rows":rows,"roster_complete":True,"registration_complete":True}).status_code == 200
    assert publish_saved(c,eroot,mode="complete",roster=["registered","not-registered","excused"],expected_registered=1).status_code == 200
    data = c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert data["activity_cells"] == {"registered":"positive","not-registered":"negative","excused":"excused"}


def test_managed_mobilization_preserves_explicit_scores_without_historical_home(authenticated_client, settings):
    from app.database import transaction
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    aid = c.get(root+"/alliances").json()["items"][0]["id"]
    for fid in ("zero","scorer","missing"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code == 201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=?",(aid,gid))
    eid = c.post(root+f"/alliances/{aid}/events",json={"event_type":"alliance_mobilization","occurred_on":"2026-11-23"}).json()["id"]
    s = event_editor.read(settings.database_path,gid,eid)["sessions"][0]
    event_editor.save(settings.database_path,gid,eid,s["id"],SessionSave(revision=s["revision"],rows=[
        {"fid":"zero","nickname":"zero","metrics":{"points":0}},
        {"fid":"scorer","nickname":"scorer","metrics":{"points":100}},
        {"fid":"missing","nickname":"missing"}]))
    assert publish_saved(c,f"/api/v1/groups/{gid}/events/{eid}").status_code==200
    event = c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert event["contribution_points"] == {"zero":"0","scorer":"100"}
    assert event["activity_cells"] == {"zero":"recorded","scorer":"recorded","missing":"unknown"}
    assert event["metrics"]["points"]["samples"] == 2
    assert event["contribution_complete"] is False



@pytest.mark.parametrize("kind", ["foundry","canyon"])
def test_managed_partial_battle_preserves_positive_evidence_without_penalty(authenticated_client, settings, kind):
    from app.database import transaction
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    aid = c.get(root+"/alliances").json()["items"][0]["id"]
    for fid in ("attended","zero","missing"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code == 201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=?",(aid,gid))
    eid = c.post(root+f"/alliances/{aid}/events",json={"event_type":kind,"occurred_on":"2026-11-23"}).json()["id"]
    s = event_editor.create_session(settings.database_path,gid,eid,SessionCreate(
        session_key="legion_1",started_at="2026-11-23T18:00:00Z"))["sessions"][0]
    rows = [{"fid":fid,"nickname":fid,"registration":"registered","role":"main","metrics":metrics}
            for fid,metrics in (("attended",{"personal_points":100}),("zero",{"personal_points":0}),("missing",{}))]
    event_editor.save(settings.database_path,gid,eid,s["id"],SessionSave(revision=s["revision"],rows=rows))
    assert publish_saved(c,f"/api/v1/groups/{gid}/events/{eid}").status_code==200
    data = c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert data["activity_cells"] == {"attended":"positive","zero":"unknown","missing":"unknown"}
    assert data["metrics"]["registration"]["positive"] == 3
    assert data["metrics"]["attendance"]["positive"] == 1
    assert data["metrics"]["attendance"]["negative"] == 0
    assert data["metrics"]["reliability"]["negative"] == 0
    assert data["metrics"]["reliability"]["unknown"] == 2
    assert data["metrics"]["personal_points"]["samples"] == 2


@pytest.mark.parametrize("kind", ["foundry", "canyon"])
def test_legion_registration_is_once_per_cycle_even_with_mixed_legacy_evidence(kind):
    def entry(*registrations, **extra):
        return {"sessions":[{"registration_outcome":r,"attendance_outcome":"unknown","metrics":{}}
                            for r in registrations], **extra}
    data=analytics.aggregate([
        entry("positive", "positive"),
        entry("unknown", "unknown"),
        entry("unknown",cycle_registration="negative",cycle_attendance="negative"),
    ],kind)
    assert data["registration"]=={"positive":1,"negative":1,"excused":0,"unknown":1,"known":2,"eligible_unknown":1,"rate":50.0}
    assert data["missed_unregistered"]==1
    assert data["reliability"]["unknown"]==2
    assert data["no_shows"]==0


@pytest.mark.parametrize("kind", ["foundry", "canyon"])
def test_published_partial_battle_shares_event_denominator(authenticated_client,settings,kind):
    from test_legion_publication import setup_battle, row, payload
    from test_bear_publication import save, DAY
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    # A tracked player without date-specific home has saved direct evidence;
    # the academy-only player is not part of managed analytics.
    save(c,event,l1,[row("present",100),row("unknown",50),row("visitor",75)],
         foundry_details={"main_count":3,"substitute_count":0})
    editor=save(c,event,l2,[row("absent",0)],foundry_details={"main_count":1,"substitute_count":0})
    assert c.post(event+"/publish-legions",json=payload(editor)).status_code==200
    query={"start":DAY,"end":DAY}
    report=c.get(root+"/analytics",params=query).json()["events"][0]
    assert report["metrics"]["registration"]["positive"]==3
    assert report["metrics"]["attendance"]["positive"]==2
    assert report["metrics"]["reliability"]["negative"]==1
    assert report["metrics"]["personal_points"]["total"]=="150"
    listed=c.get(root+f"/alliances/{aid}/events").json()["items"][0]
    recent=c.get(root+"/overview").json()["recent_events"][0]
    assert listed["participant_count"]==recent["participant_count"]==2
    assert listed["participant_complete"] is False
    assert len(c.get(event+"/editor").json()["sessions"][0]["rows"])==3


def test_personal_overall_coverage_uses_event_date_home_and_saved_evidence(authenticated_client,settings):
    from app.database import transaction
    from app.services import analytics
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    root=f"/api/v1/groups/{gid}"
    primary=c.get(root+"/alliances").json()["items"][0]["id"]
    host=c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    for fid in ("returner","late","missing","visitor"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        for fid,home in (("returner",primary),("late",primary),("missing",primary),("visitor",host)):
            db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active',source_type='whiteoutstats' WHERE player_fid=? AND group_id=?",(home,fid,gid))
        for fid,home,start,end in (("returner",primary,"2026-01-01","2026-01-10"),("returner",host,"2026-01-10","2026-01-20"),("returner",primary,"2026-01-20",None),("late",primary,"2026-01-20",None),("missing",primary,"2026-01-01",None),("visitor",host,"2026-01-01",None)):
            db.execute("""INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,ended_observed_at,source_type)
                VALUES (?,?,?,?,?,'transition_rule')""",(fid,gid,home,start,end))
    for day,rows in (("2026-01-05",[{"fid":"returner","nickname":"returner","registration":"registered"},{"fid":"late","nickname":"late","registration":"registered"}]),
                     ("2026-01-15",[{"fid":"returner","nickname":"returner","registration":"registered"},{"fid":"visitor","nickname":"visitor","registration":"registered"}]),
                     ("2026-01-20",[{"fid":"returner","nickname":"returner","registration":"registered"}]),
                     ("2026-01-25",[{"fid":"returner","nickname":"returner","registration":"registered"},{"fid":"late","nickname":"late","registration":"registered"},{"fid":"missing","nickname":"missing"}])):
        eid=c.post(root+f"/alliances/{primary}/events",json={"event_type":"alliance_championship","occurred_on":day}).json()["id"]
        e=event_editor.read(settings.database_path,gid,eid)
        s=e["sessions"][0]
        event_editor.save(settings.database_path,gid,eid,s["id"],SessionSave(revision=s["revision"],rows=rows))
        assert publish_saved(c,root+"/events/"+eid).status_code==200
    report=c.get(root+"/analytics?start=2026-01-01&end=2026-01-31").json()
    players={p["fid"]:p for p in report["players"]}
    assert "visitor" not in players
    r=players["returner"]["overall_coverage"]
    assert (r["expected"],r["resolved"],r["outside"],r["unresolved_home"],r["unverified_evidence"])==(2,2,1,1,1)
    assert r["last_activity"]=="2026-01-25"
    cells=[e["personal_activity"]["returner"] for e in report["events"]]
    assert [v["home"] for v in cells]==["primary","outside","unresolved","primary"]
    assert [v["outcome"] for v in cells]==["positive","unknown","positive","positive"]
    assert cells[1]["recorded"] is False
    assert cells[2]["registration"]=="positive"
    assert players["returner"]["current_home_since"]=="2026-01-20"
    assert players["missing"]["current_home_since"]=="2026-01-01"
    assert report["events"][0]["personal_activity"]["missing"]=={"home":"primary","outcome":"unknown","recorded":False,"registration":"unknown","partial_battle":False}
    l=players["late"]["overall_coverage"]
    assert (l["expected"],l["resolved"],l["unresolved_home"],l["unverified_evidence"],l["unobserved"])==(1,1,3,1,0)
    assert players["late"]["metrics"]["alliance_championship"]["registration"]["positive"]==2
    m=players["missing"]["overall_coverage"]
    assert (m["expected"],m["resolved"],m["unknown"],m["unobserved"])==(4,0,1,3)
    assert m["last_activity"] is None
    single=c.get(root+"/players/returner/activity?start=2026-01-01&end=2026-01-31").json()
    assert single["players"][0]["overall_coverage"]==r


def test_overall_coverage_excludes_mobilization_and_counts_registered_no_show():
    from app.services.analytics import new_overall_coverage,record_overall_coverage
    c={"p":new_overall_coverage(),"q":new_overall_coverage(),"r":new_overall_coverage()}
    homes={f:{"a"} for f in c}
    event={"alliance_id":"a","occurred_on":"2026-01-01","event_type":"alliance_mobilization"}
    entries=[{"fid":"p","event_type":"alliance_mobilization","sessions":[{"metrics":{"points":0},"eligibility":"confirmed"}]},
             {"fid":"q","event_type":"alliance_mobilization","sessions":[{"metrics":{"missions_completed":5},"eligibility":"confirmed"}]},
             {"fid":"r","event_type":"alliance_mobilization","sessions":[{"metrics":{},"eligibility":"no_duty"}]}]
    record_overall_coverage(c,event,homes,entries,{},False,{"p":"0"},False)
    assert all(v==new_overall_coverage() for v in c.values())
    assert c["p"]["last_activity"] is None
    event={"alliance_id":"a","occurred_on":"2026-01-02","event_type":"canyon"}
    entry={"fid":"p","event_type":"canyon","cycle_attendance":"negative","cycle_registration":"positive","sessions":[{"registration_outcome":"positive","attendance_outcome":"negative"}]}
    record_overall_coverage(c,event,homes,[entry],{},True,{},True)
    assert c["p"]["last_activity"]=="2026-01-02"
    assert c["p"]["resolved"]==1


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_alliance_participation_counts_players_not_legion_obligations(kind):
    event={"alliance_id":"a","event_type":kind}
    def entry(fid, outcomes,reg="positive",home="a"):
        return {"fid":fid,"home_alliance_id":home,"cycle_registration":reg,
                "sessions":[{"registration_outcome":"positive","attendance_outcome":o} for o in outcomes]}
    entries=[entry("p",["positive","negative"]),entry("q",["positive"]),entry("r",["negative"]),
             entry("s",["unknown"]),entry("t",[],reg="negative"),entry("e",[],reg="excused"),
             entry("visitor",["positive"],home="b"),entry("unresolved",["positive"],home=None)]
    homes={f:{"a"} for f in ("p","q","r","s","t","e","missing")}
    homes["visitor"]={"b"}
    summary=analytics.participation_summary(event,entries,homes,{},False,[{},{}])
    assert summary["eligible"]==7
    assert summary["registration"]==analytics.counts(["positive"]*4+["negative","excused","unknown"])
    assert summary["attendance"]==analytics.counts(["positive","positive","negative","unknown"])
    assert summary["conflicting_legions"]==1
    assert summary["unresolved_home"]==1


def test_bear_legacy_positive_damage_counts_any_host_and_missing_home_not_absence():
    def session(key,host,rows):
        return {"id":key,"session_key":key,"started_at":"2026-01-01","host_alliance_id":host,"rows":rows,
                "roster_complete":False,"registration_complete":False,"attendance_complete":False}
    def row(fid,damage):
        return {"nickname":fid,"eligibility":"unknown","registration":"unknown","attendance":"unknown","role":None,
                "registered_by":None,"metrics":{"damage":damage}}
    event={"id":"e","event_type":"bear_trap","alliance_id":"a","alliance_name":"VZN","occurred_on":"2026-01-01","bear_cycle_complete":False}
    ss=[session("trap_1","a",{"p":row("p",5)}),session("trap_2","a",{"p":row("p",10)}),
        session("trap_3","b",{"q":row("q",15),"visitor":row("visitor",100)})]
    homes={"p":{"a"},"q":{"a"},"missing":{"a"},"visitor":{"b"}}
    entries,_=analytics.project_event(event,ss,{},homes,set(homes),False,alliance_id="a",managed=True)
    summary=analytics.participation_summary(event,entries,homes,{},False,ss)
    assert summary["attendance"]==analytics.counts(["positive","positive","unknown"])
    assert summary["session_count"]==3
    assert analytics.aggregate(entries,"bear_trap")["damage"]["total"]=="30"


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_chat_export_selected_not_applicants_and_preserves_excused(kind):
    def entry(fid, items, outcome="unknown", home="a"):
        return {"fid":fid,"home_alliance_id":home,"cycle_attendance":outcome,"sessions":[
            {"session_key":key,"registration":"registered","registration_outcome":"positive","attendance_outcome":value}
            for key,value in items]}
    rows=[entry("p",[("legion_1","positive"),("legion_2","negative")],"positive"),
          entry("q",[("legion_2","excused")],"excused"),
          entry("r",[("legion_1","negative")],"negative"),
          entry("s",[("legion_2","unknown")]),
          entry("visitor",[("legion_1","positive")],"positive","b"),
          entry("unknown",[("legion_2","positive")],"positive",None)]
    sessions=[{"session_key":"legion_1","registration_complete":True,"foundry_details":{"outcome":"victory"}},
              {"session_key":"legion_2","registration_complete":True,"foundry_details":{"outcome":"defeat"}}]
    result,outcomes=analytics.chat_event_summary({"event_type":kind},rows,{"p","q","r","s","missing"},sessions)
    assert result["applicants"] is None
    assert result["assigned"]==4 and result["assignment_complete"]
    assert result["attendance"]==analytics.counts(["positive","excused","negative","unknown"])
    assert result["conflicting_legions"]==1 and result["unresolved_home"]==1
    assert result["legions"][0]["assigned"]==2
    assert result["legions"][1]["assigned"]==3
    assert [l["outcome"] for l in result["legions"]]==["victory","defeat"]
    assert outcomes=={"p":"positive","q":"excused","r":"negative","s":"unknown","missing":"unknown"}
    missing,_=analytics.chat_event_summary({"event_type":kind},[],{"p"},[])
    assert missing["assigned"] is None and missing["applicants"] is None
    assert all(l["outcome"] is None for l in missing["legions"])


def test_chat_report_strict_scope_and_current_members(tmp_path):
    from app.database import migrate,transaction
    path=str(tmp_path/"chat.sqlite3")
    migrate(path)
    with transaction(path) as db:
        db.execute("INSERT INTO alliance_groups(id,name) VALUES ('g','Synthetic')")
        db.executemany("INSERT INTO alliances(id,group_id,name,tag,state_id,alliance_type) VALUES (?,'g',?,?,'1001',?)",
                       [("a","VZN","VZN","primary"),("b","Academy","ACA","additional")])
        homes={"p":"a","q":"a","r":"a","unknown":None,"visitor":"b"}
        for f,home in homes.items():
            db.execute("INSERT INTO players(fid,nickname) VALUES (?,?)",(f,f))
            db.execute("INSERT INTO player_group_profiles(player_fid,group_id,primary_alliance_id,status,source_type) VALUES (?,'g',?,'active','manual')",(f,home or "a"))
            if home:
                db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,'g',?,'2026-01-01','manual')",(f,home))
        for eid,kind,day in [("bear","bear_trap","2026-11-25"),("champ","alliance_championship","2026-11-26"),("draft","bear_trap","2026-11-27"),("mob","alliance_mobilization","2026-11-28")]:
            db.execute("INSERT INTO events(id,event_type,occurred_on,status,alliance_id) VALUES (?,?,?,?,'a')",(eid,kind,day,"draft" if eid=="draft" else "published"))
        for sid,key,host in [("s1","trap_1","a"),("s2","trap_2","a"),("s3","trap_3","b")]:
            db.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES (?,'bear',?,'2026-11-25T18:00Z',?)",(sid,key,host))
        db.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES ('sc','champ','main','2026-11-26T18:00Z','a')")
        for sid,f in [("s1","p"),("s2","p"),("s3","q"),("s3","visitor"),("s3","unknown")]:
            db.execute("INSERT INTO event_session_roster(session_id,player_fid,nickname,eligibility,registration,attendance) VALUES (?,?,?,'confirmed','unknown','confirmed_present')",(sid,f,f))
        for f in ("p","visitor","unknown"):
            db.execute("INSERT INTO event_session_roster(session_id,player_fid,nickname,eligibility,registration,attendance) VALUES ('sc',?,?,'confirmed','registered','unknown')",(f,f))
    result=analytics.report(path,"g",None,date(2026,11,25),date(2026,11,28),managed=True)
    by_id={e["id"]:e for e in result["events"]}
    assert "draft" not in by_id and "chat_participation" not in by_id["mob"]
    assert by_id["bear"]["chat_participation"]["attendance"]==analytics.counts(["positive","positive","unknown"])
    assert by_id["champ"]["chat_participation"]["registration"]==analytics.counts(["positive","unknown","unknown"])
    assert result["chat_overall"]=={"members":4,"active_participants":2,"all_eligible_events":1}
    individual=analytics.report(path,"g",None,date(2026,11,25),date(2026,11,28),"p",managed=True)
    assert "chat_overall" not in individual
    assert all("chat_participation" not in e for e in individual["events"])


@pytest.mark.parametrize("with_baseline",[True,False])
def test_chat_championship_reviewed_roster_without_membership_history(tmp_path,with_baseline):
    import json
    from app.database import migrate,transaction
    path=str(tmp_path/"reviewed.sqlite3")
    migrate(path)
    with transaction(path) as db:
        db.execute("INSERT INTO alliance_groups(id,name) VALUES ('g','Synthetic')")
        db.executemany("INSERT INTO alliances(id,group_id,name,tag,state_id,alliance_type) VALUES (?,'g',?,?,'1001',?)",
                       [("a","VZN","VZN","primary"),("b","Academy","ACA","additional")])
        roster=[str(i) for i in range(104)]
        for f in roster+["visitor","no-record"]:
            db.execute("INSERT INTO players(fid,nickname) VALUES (?,?)",(f,f))
            db.execute("INSERT INTO player_group_profiles(player_fid,group_id,primary_alliance_id,status,source_type) VALUES (?,'g',?,'active','manual')",(f,"b" if f=="visitor" else "a"))
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('visitor','g','b','2026-01-01','manual')")
        baseline=json.dumps({"mode":"complete","roster":roster,"expected_registered":89}) if with_baseline else None
        db.execute("INSERT INTO events(id,event_type,occurred_on,status,alliance_id,previous_publication_json) VALUES ('champ','alliance_championship','2026-11-23','published','a',?)",(baseline,))
        db.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id,roster_complete,registration_complete) VALUES ('sc','champ','main','2026-11-23T00:00Z','a',1,1)")
        for i,f in enumerate(roster+["visitor"]):
            reg="registered" if i<89 or f=="visitor" else "not_registered" if i<102 else "excused"
            db.execute("INSERT INTO event_session_roster(session_id,player_fid,nickname,eligibility,registration,attendance) VALUES ('sc',?,?,?,?,'unknown')",(f,f,"no_duty" if reg=="excused" else "confirmed",reg))
        db.execute("INSERT INTO events(id,event_type,occurred_on,status,alliance_id) VALUES ('c','canyon','2026-11-24','published','a')")
        for sid,key in (("l1","legion_1"),("l2","legion_2")):
            db.execute("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES (?,'c',?,'2026-11-24T00:00Z','a')",(sid,key))
        db.execute("INSERT INTO foundry_session_details(session_id,canyon_summary_json) VALUES ('l1',?)",(json.dumps({"rank":2,"legion":1}),))
    result=analytics.report(path,"g",None,date(2026,11,23),date(2026,11,24),managed=True)
    by_id={e["id"]:e for e in result["events"]}
    champ=by_id["champ"]["chat_participation"]
    assert champ["eligible"]==104
    assert champ["registration"]==analytics.counts(["positive"]*89+["negative"]*13+["excused"]*2)
    assert champ["unresolved_home"]==0
    cells=by_id["champ"]["personal_activity"]
    assert cells["0"]["home"]=="unresolved"
    assert cells["0"]["registration"]=="positive"
    assert cells["89"]["registration"]=="negative"
    assert cells["102"]["registration"]=="excused"
    assert not cells["no-record"]["recorded"] and cells["no-record"]["registration"]=="unknown"
    assert "visitor" not in cells or cells["visitor"]["registration"]=="unknown"
    viewer=analytics.report(path,"g",None,date(2026,11,23),date(2026,11,23),managed=True,viewer=True)
    assert viewer["events"][0]["personal_activity"]["0"]["registration"]=="positive"
    assert "previous_publication_json" not in by_id["champ"]
    assert result["chat_overall"]["active_participants"]==89
    assert [l["rank"] for l in by_id["c"]["chat_participation"]["legions"]]==[2,None]
    with transaction(path) as db:
        db.execute("UPDATE event_sessions SET roster_complete=0,registration_complete=0 WHERE id='sc'")
    partial=analytics.report(path,"g",None,date(2026,11,23),date(2026,11,23),managed=True)["events"][0]
    assert partial["chat_participation"]["eligible"]==0 and partial["chat_participation"]["registration"]["known"]==0
    # Saved registrations remain visible, but an incomplete roster cannot confirm a negative.
    assert partial["personal_activity"]["0"]["registration"]=="positive"
    assert partial["personal_activity"]["89"]["registration"]=="unknown"
