"""Calendar-aware Bear review: partial results never create cycle negatives."""
from app.database import transaction
from test_calendar import setup
from test_member_access import MEMBER_PASSWORD,sign_in
from fastapi.testclient import TestClient


DAY="2090-06-01"


def fixture(c,settings):
    root,aid=setup(c)
    gid=root.rsplit("/",1)[1]
    host=c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    for fid in ("present","visitor","unknown","absent","excused","no-duty"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid<>'visitor'",(aid,gid))
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid='visitor'",(host,gid))
        for fid,home in (("present",aid),("absent",aid),("excused",aid),("no-duty",aid),("visitor",host)):
            db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,?,?,'2090-05-01','manual')",(fid,gid,home))
    return root,aid,host


def create_event(c,root,aid):
    res=c.post(root+f"/alliances/{aid}/events",json={"event_type":"bear_trap","occurred_on":DAY})
    assert res.status_code==201,res.text
    return root+"/events/"+res.json()["id"]


def create_trap(c,event,key,host):
    res=c.post(event+"/sessions",json={"session_key":key,"started_at":DAY+"T18:00:00Z","host_alliance_id":host})
    assert res.status_code==201,res.text
    return next(s for s in res.json()["sessions"] if s["session_key"]==key)


def save(c,event,session,rows,**flags):
    res=c.put(event+"/sessions/"+session["id"],json={"revision":session["revision"],"rows":rows,**flags})
    assert res.status_code==200,res.text
    return res.json()


def row(fid,damage=None,**extra):
    return {"fid":fid,"nickname":fid,**({"metrics":{"damage":damage}} if damage is not None else {}),**extra}


def payload(editor,**extra):
    return {"mode":"partial","revisions":{s["id"]:s["revision"] for s in editor["sessions"]},
            "plan_revisions":editor["bear_plan"]["revisions"],**extra}


def report(c,root):
    return c.get(root+"/analytics",params={"start":DAY,"end":DAY}).json()["events"][0]


def test_bear_partial_positive_only_preserves_raw_and_reviewed_home(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    trap=create_trap(c,event,"trap_1",host)
    editor=save(c,event,trap,[row("present",100),row("unknown",200),row("visitor",500),
        row("absent",eligibility="confirmed",attendance="confirmed_absent")],roster_complete=True,attendance_complete=True)
    assert editor["bear_plan"]["expected_keys"]==["trap_1","trap_2"]
    p=payload(editor,home_alliances={"unknown":aid})
    for invalid in ({"roster":["absent"]},{"expected_keys":["trap_1"]},{"home_alliances":{"visitor":aid}},
                    {"revisions":{trap["id"]:0}},{"plan_revisions":{"stale":1}}):
        res=c.post(event+"/publish-bear",json={**p,**invalid})
        assert res.status_code==409,res.text
        assert c.get(event+"/editor").json()==editor
    assert c.post(event+"/publish-bear",json=p,headers={"X-CSRF-Token":"wrong"}).status_code==403
    result=c.post(event+"/publish-bear",json=p)
    assert result.status_code==200,result.text
    data=result.json()
    assert data["status"]=="published" and not data["bear_cycle_complete"]
    assert data["sessions"]==editor["sessions"]
    assert {r["fid"]:r["outcome"] for r in data["completion"]}=={"present":"positive","unknown":"positive","visitor":"positive"}
    summary=report(c,root)
    assert summary["activity_cells"]=={"present":"positive","unknown":"positive","absent":"unknown"}
    assert summary["metrics"]["attendance"]["negative"]==0
    assert summary["metrics"]["damage"]["total"]=="300"
    listing=c.get(root+f"/alliances/{aid}/events").json()["items"][0]
    assert listing["participant_count"]==2 and listing["participant_complete"] is False
    assert c.post(event+"/publish-bear",json=p).status_code==409
    assert c.put("/api/v1/admin/member-access",json={"group_id":root.rsplit("/",1)[1],"password":MEMBER_PASSWORD}).status_code==200
    with TestClient(c.app) as member:
        login=sign_in(member,MEMBER_PASSWORD)
        assert login.status_code==200,login.text
        member.headers["X-CSRF-Token"]=login.json()["csrf_token"]
        member_data=member.get(event+"/editor").json()
        assert {r["fid"] for r in member_data["completion"]}=={"present","unknown"}
        assert "bear_plan" not in member_data
        assert member.post(event+"/publish-bear",json=p).status_code==403


def test_bear_complete_requires_all_expected_sessions_not_guest_home(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    trap=create_trap(c,event,"trap_1",aid)
    editor=save(c,event,trap,[row("present",100),row("unknown",50)])
    p=payload(editor,mode="complete",expected_keys=["trap_1"],roster=["present","absent","excused","no-duty"],home_alliances={"unknown":aid},excused=["excused"],no_duty=["no-duty"])
    assert c.post(event+"/publish-bear",json=p).status_code==409
    assert c.get(event+"/editor").json()==editor
    trap2=create_trap(c,event,"trap_2",host)
    empty=c.get(event+"/editor").json()
    assert c.post(event+"/publish-bear",json=payload(empty,**{k:v for k,v in p.items() if k not in ("revisions","plan_revisions","expected_keys")},expected_keys=["trap_1","trap_2"])).status_code==409
    editor=save(c,event,trap2,[row("present",200),row("visitor",500)])
    p=payload(editor,mode="complete",expected_keys=["trap_1","trap_2"],roster=p["roster"],excused=p["excused"],no_duty=p["no_duty"],home_alliances={})
    res=c.post(event+"/publish-bear",json=p)
    assert res.status_code==200,res.text
    assert res.json()["bear_cycle_complete"] is True
    assert res.json()["sessions"]==editor["sessions"]
    unknown=next(r for r in res.json()["completion"] if r["fid"]=="unknown")
    assert unknown["outcome"]=="positive" and unknown["home_alliance_id"] is None and not unknown["roster_member"]
    summary=report(c,root)
    assert summary["activity_cells"]=={"present":"positive","absent":"negative","excused":"excused","no-duty":"excused"}
    assert summary["metrics"]["damage"]["total"]=="300"
    assert summary["metrics"]["attendance"]["positive"]==1
    listing=c.get(root+f"/alliances/{aid}/events").json()["items"][0]
    assert listing["participant_count"]==1 and listing["participant_complete"] is True


def test_bear_calendar_requires_linked_plan_and_accepts_explicit_cancellation(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    urls=[]
    for n,owner in ((1,aid),(2,host)):
        fields={"event_type":"bear_trap","scope":"alliance","alliance_id":owner,"state_id":"1001","starts_at":DAY+f"T1{n}:00Z","precision":"minute","phase":f"Trap {n}","confidence":"confirmed"}
        res=c.post(root+"/calendar",json=fields)
        assert res.status_code==201,res.text
        url=root+"/calendar/"+res.json()["items"][0]["id"]
        assert c.put(url+"/entry-group",json={"revision":1,"cycle_date":DAY,"session_key":f"trap_{n}"}).status_code==200
        urls.append((url,fields))
    link=c.post(urls[0][0]+"/start-entry",json={"revision":2,"confirmed":True}).json()["linked"]
    event=root+"/events/"+link["id"]
    initial=c.get(event+"/editor").json()
    editor=save(c,event,initial["sessions"][0],[row("present",100)])
    assert editor["bear_plan"]["expected_keys"]==["trap_1","trap_2"]
    assert [s["linked"] for s in editor["bear_plan"]["slots"]]==[1,0]
    p=payload(editor,mode="complete",expected_keys=["trap_1"],roster=["present","absent"],home_alliances={})
    assert c.post(event+"/publish-bear",json=p).status_code==409
    # Linked actual evidence must not be cancelled, and grouping identity
    # cannot be changed in the same request as a cancellation.
    assert c.put(urls[0][0],json={**urls[0][1],"revision":3,"schedule_status":"cancelled"}).status_code==409
    assert c.put(urls[1][0],json={**urls[1][1],"revision":2,"phase":"Different trap","schedule_status":"cancelled"}).status_code==409
    # Cancel the explicitly grouped second trap, not an inferred forecast.
    cancel=c.put(urls[1][0],json={**urls[1][1],"revision":2,"schedule_status":"cancelled"})
    assert cancel.status_code==200,cancel.text
    assert c.post(event+"/publish-bear",json=p).status_code==409
    editor=c.get(event+"/editor").json()
    assert editor["bear_plan"]["expected_keys"]==["trap_1"]
    assert editor["bear_plan"]["slots"][1]["schedule_status"]=="cancelled"
    res=c.post(event+"/publish-bear",json=payload(editor,mode="complete",expected_keys=["trap_1"],roster=["present","absent"]))
    assert res.status_code==200,res.text
    assert report(c,root)["activity_cells"]=={"present":"positive","absent":"negative"}
    # A finalized cycle cannot retroactively restore a cancelled slot.
    assert c.put(urls[1][0],json={**urls[1][1],"revision":3,"schedule_status":"scheduled"}).status_code==409


def test_bear_conflicting_history_cannot_be_overridden(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    gid=root.rsplit("/",1)[1]
    with transaction(settings.database_path) as db:
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,ended_observed_at,source_type) VALUES ('unknown',?,?,'2090-04-01','2090-07-01','manual')",(gid,aid))
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('unknown',?,?,'2090-05-01','manual')",(gid,host))
    event=create_event(c,root,aid)
    trap=create_trap(c,event,"trap_1",aid)
    editor=save(c,event,trap,[row("unknown",500),row("present",100)])
    assert editor["historical_conflicts"]==["unknown"]
    assert c.post(event+"/publish-bear",json=payload(editor,home_alliances={"unknown":aid})).status_code==409
    assert c.get(event+"/editor").json()==editor
    res=c.post(event+"/publish-bear",json=payload(editor))
    assert res.status_code==200,res.text
    assert report(c,root)["activity_cells"]=={"present":"positive"}


def test_three_traps_one_primary_cycle_including_academy_only_attendance(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    first=create_trap(c,event,"trap_1",aid)
    save(c,event,first,[row("present",100)])
    second=create_trap(c,event,"trap_2",aid)
    save(c,event,second,[row("present",200)])
    third=create_trap(c,event,"trap_3",host)
    editor=save(c,event,third,[row("unknown",300),row("visitor",500)])
    assert editor["bear_plan"]["expected_keys"]==["trap_1","trap_2","trap_3"]
    p=payload(editor,mode="complete",expected_keys=["trap_1","trap_2","trap_3"],roster=["present","unknown","absent","excused","no-duty"],
              home_alliances={"unknown":aid},excused=["excused"],no_duty=["no-duty"])
    res=c.post(event+"/publish-bear",json=p)
    assert res.status_code==200,res.text
    result=report(c,root)
    assert result["metrics"]["attendance"]["positive"]==2
    assert result["metrics"]["attendance"]["negative"]==1
    assert result["metrics"]["damage"]["total"]=="600"
    summary=result["participation"]
    assert summary["eligible"]==5
    assert summary["attendance"]["known"]==3
    assert summary["attendance"]["excused"]==2
    assert summary["session_count"]==3
    assert summary["complete_cycles"]==1


def test_bear_three_traps_full_cycle_counts_primary_members_once(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    first=create_trap(c,event,"trap_1",aid)
    save(c,event,first,[row("present",100)])
    second=create_trap(c,event,"trap_2",aid)
    save(c,event,second,[row("present",200)])
    third=create_trap(c,event,"trap_3",host)
    editor=save(c,event,third,[row("absent",300),row("visitor",999)])
    # "absent" is a known VZN player who attended ONLY at the academy.
    # "visitor" belongs to the academy, not VZN.
    p=payload(editor,mode="complete",expected_keys=["trap_1","trap_2","trap_3"],
              roster=["present","absent","excused","no-duty"],
              home_alliances={},excused=[],no_duty=["no-duty"])
    res=c.post(event+"/publish-bear",json=p)
    assert res.status_code==200,res.text
    summary=report(c,root)
    assert summary["participation"]["eligible"]==4
    assert summary["participation"]["session_count"]==3
    assert summary["participation"]["complete_cycles"]==1
    assert summary["participation"]["attendance"]=={
        "positive":2,"negative":1,"excused":1,"unknown":0,
        "known":3,"eligible_unknown":0,"rate":66.67}
    assert summary["activity_cells"]=={"present":"positive","absent":"positive","excused":"negative","no-duty":"excused"}
    assert summary["metrics"]["damage"]["total"]=="600"
    assert c.get(root+f"/alliances/{aid}/events").json()["items"][0]["participant_count"]==2


def test_automatic_three_traps_needs_no_individual_home_review(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    first=create_trap(c,event,"trap_1",aid)
    save(c,event,first,[row("visitor",100),row("unknown",50)])
    second=create_trap(c,event,"trap_2",aid)
    save(c,event,second,[row("visitor",200)])
    third=create_trap(c,event,"trap_3",host)
    editor=c.get(event+"/editor").json()
    args=dict(mode="complete",automatic=True,expected_keys=["trap_1","trap_2","trap_3"],
              roster=["present","absent","excused","no-duty"],excused=["excused"],no_duty=["no-duty"])
    assert c.post(event+"/publish-bear",json=payload(editor,**args)).status_code==409
    assert c.get(event+"/editor").json()==editor
    editor=save(c,event,third,[row("visitor",500),row("present",300)])
    res=c.post(event+"/publish-bear",json=payload(editor,**args))
    assert res.status_code==200,res.text
    data=res.json()
    assert data["bear_cycle_complete"] is True
    assert data["sessions"]==editor["sessions"]
    assert report(c,root)["activity_cells"]=={"present":"positive","absent":"negative","excused":"excused","no-duty":"excused"}
    assert report(c,root)["metrics"]["damage"]["total"]=="300"
