"""Membership review, explicit outside and revision-safe officer decisions."""
from datetime import datetime, timezone

from fastapi.testclient import TestClient
from app.database import transaction
from app.services import analytics, membership, whiteoutstats
from app.services.alliance_scope import event_home_sets, OUTSIDE_HOME
from test_api import create_onboarded_group
from test_member_access import MEMBER_PASSWORD, sign_in
from publication_helpers import publish_saved


def setup(c,settings):
    gid=create_onboarded_group(c)["id"]
    root=f"/api/v1/groups/{gid}"
    primary=c.get(root+"/alliances").json()["items"][0]["id"]
    host=c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    for fid in ("leaver","other"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        for fid in ("leaver","other"):
            db.execute("UPDATE player_group_profiles SET status='active',primary_alliance_id=?,source_type='whiteoutstats' WHERE group_id=? AND player_fid=?",(primary,gid,fid))
            db.execute("""INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type)
                VALUES (?,?,?,'2025-01-01','transition_rule')""",(fid,gid,primary))
        db.execute("""INSERT INTO player_membership_observations(player_fid,group_id,alliance_id,observed_at,source_type)
            VALUES ('leaver',?,?,'2025-01-02T00:00:00Z','whiteoutstats')""",(gid,primary))
        snap=db.execute("""INSERT INTO alliance_stat_snapshots(alliance_id,group_id,source_observed_at,received_at,roster_complete)
            VALUES (?,?,'2025-01-03T00:00:00Z','2025-01-03T00:00:00Z',1)""",(primary,gid)).lastrowid
        db.execute("""INSERT INTO player_roster_absence_observations(player_fid,group_id,alliance_id,alliance_snapshot_id,observed_at)
            VALUES ('leaver',?,?,?,'2025-01-03T00:00:00Z')""",(gid,primary,snap))
    return gid,root,primary,host


def decision(c,url,**patch):
    state=c.get(url).json()
    return c.post(url,json={"action":"change","revision":state["revision"],"confirmed":True,"reason":"Verified membership change",
                           "alliance_id":None,"effective_on":"2025-01-04",**patch})


def test_departure_return_and_historical_analytics(authenticated_client,settings):
    c=authenticated_client
    gid,root,primary,host=setup(c,settings)
    url=root+"/players/leaver/membership"
    assert [r["fid"] for r in c.get(root+"/membership-review").json()["items"]]==["leaver"]
    assert c.get(root+"/players").json()["total"]==2
    state=c.get(url).json()
    assert c.post(url,json={"action":"change","revision":state["revision"],"reason":"confirmed departure","confirmed":True,
        "effective_on":"2025-01-04"},headers={"X-CSRF-Token":"wrong"}).status_code==403
    result=decision(c,url)
    assert result.status_code==200,result.text
    assert result.json()["status"]=="archived"
    assert c.get(root+"/players").json()["total"]==1
    assert [p["fid"] for p in c.get(root+"/players?affiliation=former").json()["items"]]==["leaver"]
    assert c.get(root+"/membership-review").json()["items"]==[]
    assert decision(c,url,revision=state["revision"],alliance_id=primary,effective_on="2025-01-08").status_code==409
    with transaction(settings.database_path) as db:
        assert event_home_sets(db,gid,"2025-01-03")["leaver"]=={primary}
        assert event_home_sets(db,gid,"2025-01-04")["leaver"]=={OUTSIDE_HOME}
        whiteoutstats._apply_membership(db,fid="leaver",group_id=gid,alliance_id=primary,observed_at="2025-01-09T01:00:00Z",state_id="1001")
        assert db.execute("SELECT status FROM player_group_profiles WHERE group_id=? AND player_fid='leaver'",(gid,)).fetchone()[0]=="archived"
    assert c.get(root+"/membership-review").json()["items"][0]["fid"]=="leaver"
    # Historical raw ordinary-event result is retained but excluded on the confirmed outside day.
    eid=c.post(root+f"/alliances/{primary}/events",json={"event_type":"alliance_championship","occurred_on":"2025-01-05"}).json()["id"]
    event=root+"/events/"+eid
    s=c.get(event+"/editor").json()["sessions"][0]
    assert c.put(event+"/sessions/"+s["id"],json={"revision":s["revision"],"rows":[
        {"fid":"leaver","nickname":"leaver","registration":"registered"},{"fid":"other","nickname":"other","registration":"registered"}]}).status_code==200
    assert publish_saved(c,event).status_code==200
    report=c.get(root+"/analytics?start=2025-01-05&end=2025-01-05").json()["events"][0]
    assert report["activity_cells"]=={"other":"positive"}
    assert c.get(event+"/editor").json()["sessions"][0]["rows"][0]["fid"]=="leaver"
    assert c.get(root+f"/alliances/{primary}/events").json()["items"][0]["participant_count"]==1
    assert decision(c,url,alliance_id=primary,effective_on="2025-01-10").status_code==200
    assert c.get(root+"/players").json()["total"]==2
    with transaction(settings.database_path) as db:
        assert event_home_sets(db,gid,"2025-01-09")["leaver"]=={OUTSIDE_HOME}
        assert event_home_sets(db,gid,"2025-01-10")["leaver"]=={primary}
        assert db.execute("SELECT COUNT(*) FROM audit_log WHERE entity_type='player_alliance_transition'").fetchone()[0]==2
    assert c.get(root+"/analytics?start=2025-01-05&end=2025-01-05").json()["events"][0]["activity_cells"]=={"other":"positive"}
    assert c.put("/api/v1/admin/member-access",json={"group_id":gid,"password":MEMBER_PASSWORD}).status_code==200
    with TestClient(c.app) as member:
        login=sign_in(member,MEMBER_PASSWORD)
        assert login.status_code==200
        assert member.get(url).status_code==403
        assert member.get(root+"/membership-review").status_code==403
        assert member.post(url,json={"action":"temporary","revision":"0"*64,"reason":"test","confirmed":True},headers={"X-CSRF-Token":login.json()["csrf_token"]}).status_code==403
        player=member.get(root+"/players/leaver").json()
        assert len(player["home_history"])==3
        assert "reason" not in str(player["home_history"])


def test_temporary_acknowledgment_and_closed_correction(authenticated_client,settings):
    c=authenticated_client
    gid,root,primary,host=setup(c,settings)
    url=root+"/players/leaver/membership"
    state=c.get(url).json()
    r=c.post(url,json={"action":"temporary","revision":state["revision"],"confirmed":True,"reason":"Known visit"})
    assert r.status_code==200,r.text
    assert r.json()["home_alliance_id"]==primary and not r.json()["manual_home"]
    assert c.get(root+"/membership-review").json()["items"]==[]
    assert decision(c,url,alliance_id=host,effective_on="2025-01-04").status_code==200
    assert decision(c,url,alliance_id=primary,effective_on="2025-01-03").status_code==409
    assert decision(c,url,alliance_id=primary,effective_on="2025-01-10").status_code==200
    s=c.get(url).json()
    prior=next(h for h in s["history"] if h["alliance_id"]==host)
    r=c.post(url,json={"action":"correct","revision":s["revision"],"confirmed":True,"reason":"Verified outside interval",
        "interval_id":prior["id"],"alliance_id":None})
    assert r.status_code==200,r.text
    assert r.json()["home_alliance_id"]==primary
    assert r.json()["decisions"][0]["decision"]["before_interval"]["alliance_id"]==host
    with transaction(settings.database_path) as db:
        assert event_home_sets(db,gid,"2025-01-05")["leaver"]=={OUTSIDE_HOME}
    s=c.get(url).json()
    r=c.post(url,json={"action":"resume","revision":s["revision"],"confirmed":True,"reason":"Resume sync"})
    assert r.status_code==200,r.text
    assert not r.json()["manual_home"]
    with transaction(settings.database_path) as db:
        whiteoutstats._apply_membership(db,fid="leaver",group_id=gid,alliance_id=host,observed_at="2025-01-11T00:00:00Z",state_id="1001")
        assert db.execute("SELECT COUNT(*) FROM player_alliance_transitions WHERE group_id=? AND classification='temporary_pending'",(gid,)).fetchone()[0]==0


def test_change_rejects_same_day_overlap_and_unconfirmed_identity(authenticated_client,settings):
    c=authenticated_client
    gid,root,primary,host=setup(c,settings)
    url=root+"/players/leaver/membership"
    with transaction(settings.database_path) as db:
        db.execute("""UPDATE player_primary_alliance_history SET ended_observed_at='2025-01-04T12:00:00Z'
            WHERE group_id=? AND player_fid='leaver'""",(gid,))
    assert decision(c,url,effective_on="2025-01-04").status_code==409
    assert decision(c,url,effective_on="2025-01-05").status_code==200
    assert c.post(root+"/players",json={"fid":"technical","nickname":"Technical"}).status_code==201
    assert decision(c,root+"/players/technical/membership",alliance_id=primary).status_code==409
