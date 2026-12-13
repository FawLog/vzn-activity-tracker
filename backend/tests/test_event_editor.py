from app.services import event_editor
from app.services.event_editor import SessionCreate, SessionSave
from test_api import create_onboarded_group
import pytest
from publication_helpers import publish_saved,complete_cycle


def test_manual_sessions_and_evidence(authenticated_client, settings):
    client = authenticated_client
    group = create_onboarded_group(client)
    gid = group["id"]
    aid = client.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("main", "reserve"):
        assert client.post(f"/api/v1/groups/{gid}/players", json={"fid": fid, "nickname": fid}).status_code == 201
    event = client.post(f"/api/v1/groups/{gid}/alliances/{aid}/events", json={"event_type":"foundry","occurred_on":"2026-11-15"}).json()
    eid = event["id"]
    path = settings.database_path
    session = event_editor.create_session(path,gid,eid,SessionCreate(session_key="legion_1",started_at="2026-11-15T17:00:00Z"))["sessions"][0]
    sid = session["id"]
    rows = [{"fid":fid,"nickname":fid,"eligibility":"confirmed","registration":"registered","role":role,"attendance":"confirmed_absent"} for fid,role in (("main","main"),("reserve","substitute"))]
    with pytest.raises(ValueError, match="Absence requires"):
        event_editor.save(path,gid,eid,sid,SessionSave(revision=0,rows=[{"fid":"main","nickname":"main","attendance":"confirmed_absent"}]))
    result = event_editor.save(path,gid,eid,sid,SessionSave(revision=0,rows=rows))
    assert not result["sessions"][0]["attendance_complete"]
    assert not result["sessions"][0]["roster_complete"]
    assert [r["attendance"] for r in result["sessions"][0]["rows"]] == ["confirmed_absent","confirmed_absent"]
    with pytest.raises(ValueError, match="reload"):
        event_editor.save(path,gid,eid,sid,SessionSave(revision=0,rows=[]))
    with pytest.raises(LookupError):
        event_editor.read(path,"other",eid)
    # Foundry registration and manual absence flags alone are not battle results.
    with pytest.raises(ValueError, match="Registration alone must remain a draft"):
        event_editor.publish_legions(path,gid,eid,event_editor.LegionPublication(mode="partial",revisions={sid:1}))
    assert event_editor.read(path,gid,eid)["status"] == "draft"
    rows = [{**row, "metrics": {"personal_points": 0}} for row in rows]
    result = event_editor.save(path,gid,eid,sid,SessionSave(revision=1,attendance_complete=True,roster_complete=True,registration_complete=True,results_complete=True,foundry_details={"main_count":1,"substitute_count":1},rows=rows))
    assert all(r["metrics"]["personal_points"] == 0 for r in result["sessions"][0]["rows"])
    assert event_editor.publish_legions(path,gid,eid,event_editor.LegionPublication(mode="partial",revisions={sid:2}))["status"] == "published"
    with pytest.raises(ValueError,match="draft"):
        event_editor.save(path,gid,eid,sid,SessionSave(revision=2,rows=[]))


def test_session_http_save_contract(authenticated_client):
    client = authenticated_client
    gid = create_onboarded_group(client)["id"]
    aid = client.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    assert client.post(f"/api/v1/groups/{gid}/players", json={"fid":"bear-player","nickname":"Bear Player"}).status_code == 201
    eid = client.post(f"/api/v1/groups/{gid}/alliances/{aid}/events", json={"event_type":"bear_trap","occurred_on":"2026-11-15"}).json()["id"]
    root = f"/api/v1/groups/{gid}/events/{eid}"
    response = client.post(root+"/sessions", json={"session_key":"trap_1","started_at":"2026-11-15T17:00:00Z"})
    assert response.status_code == 201, response.text
    session = response.json()["sessions"][0]
    assert "event_id" not in session
    assert session["roster_complete"] is False
    sid = session["id"]
    payload = {key:value for key,value in session.items() if key not in ("id","session_key","started_at","host_alliance_id")}
    payload["rows"] = [{"fid":"bear-player","nickname":"Bear Player","metrics":{"damage":4500000000}}]
    saved = client.put(root+"/sessions/"+sid, json=payload)
    assert saved.status_code == 200, saved.text
    session = saved.json()["sessions"][0]
    assert session["rows"][0]["metrics"]["damage"] == 4500000000
    payload = {key:value for key,value in session.items() if key not in ("id","session_key","started_at","host_alliance_id")}
    assert client.put(root+"/sessions/"+sid, json=payload).status_code == 200
    assert client.get(root+"/editor").json()["sessions"][0]["revision"] == 2


def test_event_management_lifecycle(authenticated_client):
    client = authenticated_client
    gid = create_onboarded_group(client)["id"]
    aid = client.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    assert client.post(f"/api/v1/groups/{gid}/players",json={"fid":"p1","nickname":"Player"}).status_code == 201
    event = client.post(f"/api/v1/groups/{gid}/alliances/{aid}/events",json={"event_type":"alliance_championship","occurred_on":"2026-11-25"}).json()
    root = f"/api/v1/groups/{gid}/events/{event['id']}"
    sessions = client.get(root+"/editor").json()["sessions"]
    assert len(sessions)==1 and sessions[0]["session_key"]=="main"
    sid=sessions[0]["id"]
    assert client.post(root+"/manage",json={"action":"delete","confirmed":False}).status_code==409
    assert client.post(root+"/manage",json={"action":"date","confirmed":True,"occurred_on":"2026-11-26"}).status_code==200
    assert client.get(root).json()["occurred_on"]=="2026-11-26"
    session=client.get(root+"/editor").json()["sessions"][0]
    assert session["started_at"].startswith("2026-11-26")
    assert client.put(root+"/sessions/"+sid,json={"revision":session["revision"],"rows":[{"fid":"p1","nickname":"Player","registration":"registered"}]}).status_code==200
    assert client.post(root+"/manage",json={"action":"date","confirmed":True,"occurred_on":"2026-11-27"}).status_code==409
    assert publish_saved(client,root).status_code==200
    assert client.post(root+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    assert client.get(root).json()["status"]=="draft"
    assert client.get(root+"/editor").json()["sessions"][0]["rows"][0]["fid"]=="p1"
    assert client.post(root+"/manage",json={"action":"delete","confirmed":True},headers={"X-CSRF-Token":"invalid"}).status_code==403
    assert client.post(root+"/manage",json={"action":"delete","confirmed":True}).status_code==200
    assert client.get(root).status_code==404
    assert client.get(f"/api/v1/groups/{gid}/players/p1?technical=true").status_code==200


@pytest.mark.parametrize("kind", ["bear_trap", "foundry", "canyon"])
def test_finalize_complete_attendance(authenticated_client, settings, kind):
    from app.services.analytics import report
    from datetime import date
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    aid = c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    academy = c.post(f"/api/v1/groups/{gid}/alliances", json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    roster = ["present","absent","excused","no-duty"]
    for fid in roster + ["visitor"]:
        assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":fid,"nickname":fid}).status_code == 201
    eid = c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events",json={"event_type":kind,"occurred_on":"2026-11-25"}).json()["id"]
    root = f"/api/v1/groups/{gid}/events/{eid}"
    keys = ["trap_1","trap_2","trap_3"] if kind=="bear_trap" else ["legion_1","legion_2"]
    revisions = {}
    for index,key in enumerate(keys):
        payload = {"session_key":key,"started_at":"2026-11-25T18:00:00Z"}
        if kind=="bear_trap" and index==2:
            payload["host_alliance_id"]=academy
        result = c.post(root+"/sessions",json=payload)
        assert result.status_code==201, result.text
        s = next(s for s in result.json()["sessions"] if s["session_key"]==key)
        rows = [{"fid":"visitor","nickname":"visitor","attendance":"confirmed_present"}] if kind=="bear_trap" or index==0 else []
        if index==len(keys)-1:
            rows.append({"fid":"present","nickname":"present","attendance":"confirmed_present","metrics":{"damage" if kind=="bear_trap" else "personal_points":100}})
        if kind!="bear_trap" and index==0:
            rows.append({"fid":"absent","nickname":"absent","registration":"registered","role":"main"})
        payload = {"revision":0,"rows":rows}
        if kind in ("foundry","canyon"):
            for row in rows:
                row["registration"] = "registered"
                row["role"] = "substitute" if row["fid"] == "absent" else "main"
                row["metrics"] = {"personal_points": 0 if row["fid"] == "absent" else 100}
            payload.update(registration_complete=True,results_complete=True,foundry_details={"main_count":sum(r["role"]=="main" for r in rows),"substitute_count":sum(r["role"]=="substitute" for r in rows)})
        result = c.put(root+"/sessions/"+s["id"],json=payload)
        assert result.status_code==200,result.text
        revisions[s["id"]]=1
    if kind=="bear_trap":
        assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":"academy-absent","nickname":"academy-absent"}).status_code == 201
        from app.database import transaction
        with transaction(settings.database_path) as db:
            db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('academy-absent',?,?,'2026-11-01','manual')",(gid,academy))
    review={"roster":roster,"excused":["excused"],"no_duty":["no-duty"],"expected_sessions":len(keys),"revisions":revisions}
    if kind=="bear_trap":
        assert complete_cycle(c,root,review).status_code==409
        review["home_alliances"]={**{f:aid for f in roster},"visitor":academy}
        assert complete_cycle(c,root,{**review,"roster":roster+["academy-absent"],"home_alliances":{**review["home_alliances"],"academy-absent":academy}}).status_code==409
        assert complete_cycle(c,root,{**review,"roster":roster+["academy-absent"],"home_alliances":{**review["home_alliances"],"academy-absent":aid}}).status_code==409
        assert complete_cycle(c,root,{**review,"home_alliances":{**review["home_alliances"],"visitor":"outside"}}).status_code==409
    if kind=="bear_trap":
        assert complete_cycle(c,root,{**review,"expected_sessions":len(keys)+1}).status_code==409
    else:
        assert c.post(root+"/publish",json={**review,"expected_sessions":len(keys)+1}).status_code==409
    assert complete_cycle(c,root,{**review,"revisions":{}}).status_code==422
    assert complete_cycle(c,root,{**review,"excused":["present"]}).status_code==409
    assert complete_cycle(c,root,{**review,"roster":roster+["outside-group"]}).status_code==409
    assert c.get(root+"/editor").json()["status"]=="draft"
    response=complete_cycle(c,root,review)
    assert response.status_code==200,response.text
    expected={"present":"positive","visitor":"positive","absent":"negative","excused":"excused","no-duty":"no_duty"}
    if kind=="bear_trap":
        scoped=report(settings.database_path,gid,academy,date(2026,11,25),date(2026,11,25))
        assert scoped["events"][0]["activity_cells"]=={"visitor":"positive"}
        assert scoped["events"][0]["metrics"]["attendance"]["rate"]==100
        combined=report(settings.database_path,gid,None,date(2026,11,25),date(2026,11,25))
        assert combined["events"][0]["metrics"]["attendance"]["known"]==3
    assert {r["fid"]:r["outcome"] for r in response.json()["completion"]}==expected
    data=report(settings.database_path,gid,aid,date(2026,11,25),date(2026,11,25))
    cells=data["events"][0]["activity_cells"]
    assert cells["present"]=="positive" and cells["absent"]==("no_show" if kind in ("foundry","canyon") else "negative")
    assert cells["excused"]=="excused" and cells["no-duty"]=="excused"
    if kind!="bear_trap":
        assert data["events"][0]["metrics"]["no_shows"]==1
    personal=report(settings.database_path,gid,None,date(2026,11,25),date(2026,11,25),"absent")
    assert personal["players"][0]["history"][0]["cycle_attendance"]=="negative"
    assert c.post(root+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    reopened=c.get(root+"/editor").json()
    assert len(reopened["completion"])==len(expected)
    assert report(settings.database_path,gid,aid,date(2026,11,25),date(2026,11,25))["published_events"]==0
    review["revisions"]={s["id"]:s["revision"] for s in reopened["sessions"]}
    review["excused"]=["excused","absent"]
    response=complete_cycle(c,root,review)
    assert response.status_code==200,response.text
    assert next(r for r in response.json()["completion"] if r["fid"]=="absent")["outcome"]=="excused"
    assert c.post(root+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    assert publish_saved(c,root).status_code==409
    assert publish_saved(c,root,allow_downgrade=True,homes=review.get("home_alliances") if kind=="bear_trap" else None).status_code==200
    completion=c.get(root+"/editor").json()["completion"]
    if kind=="bear_trap":
        assert all(r["outcome"]=="positive" and not r["roster_member"] for r in completion)
    else:
        assert completion==[]


def test_foundry_cycle_registration_and_zero_vs_missing(authenticated_client, settings):
    from app.services.analytics import report
    from datetime import date
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    aid = c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    roster = ["attended", "no-show", "unselected", "second-attendee"]
    for fid in roster:
        assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":fid,"nickname":fid}).status_code == 201
    eid = c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events", json={"event_type":"foundry","occurred_on":"2026-11-29"}).json()["id"]
    root = f"/api/v1/groups/{gid}/events/{eid}"
    def row(fid, score, role="main"):
        return {"fid":fid,"nickname":fid,"registration":"registered","role":role,
                "attendance":"confirmed_present" if score is not None and score>0 else "unknown","metrics":{} if score is None else {"personal_points":score}}
    ids = []
    for key in ("legion_1","legion_2"):
        result = c.post(root+"/sessions", json={"session_key":key,"started_at":"2026-11-29T18:00:00Z"})
        assert result.status_code==201
        ids.append(next(s["id"] for s in result.json()["sessions"] if s["session_key"]==key))
    l1 = [row("no-show",0,"substitute")]
    l2 = [row("attended",100),row("second-attendee",200)]
    def save(sid, revision, rows, complete=True):
        return c.put(root+"/sessions/"+sid,json={"revision":revision,"rows":rows,"registration_complete":True,"results_complete":complete,
            "foundry_details":{"main_count":sum(r["role"]=="main" for r in rows),"substitute_count":sum(r["role"]=="substitute" for r in rows),
                "outcome":"victory" if sid==ids[0] else "defeat","own_score":200 if sid==ids[0] else 100,"opponent_score":100 if sid==ids[0] else 200}})
    invalid={"revision":0,"rows":l1,"registration_complete":True,"foundry_details":{"main_count":2,"substitute_count":0}}
    assert c.put(root+"/sessions/"+ids[0],json=invalid).status_code==409
    assert save(ids[0],0,l1,False).status_code==200
    assert save(ids[1],0,[row("attended",None),row("second-attendee",200)],False).status_code==200
    listing = f"/api/v1/groups/{gid}/alliances/{aid}/events"
    draft = next(r for r in c.get(listing).json()["items"] if r["id"] == eid)
    assert (draft["participant_count"], draft["participant_label"], draft["participant_complete"]) == (3, "Registered", True)
    review={"roster":roster,"expected_sessions":2,"revisions":dict.fromkeys(ids,1)}
    # Old API must not implicitly attest the evidence. The new review is explicit.
    assert c.post(root+"/publish",json=review).status_code==409
    assert save(ids[0],1,l1).status_code==200
    review["revisions"][ids[0]]=2
    assert c.post(root+"/publish",json=review).status_code==409
    assert save(ids[1],1,l2).status_code==200
    review["revisions"][ids[1]]=2
    assert complete_cycle(c,root,review).status_code==200
    data=report(settings.database_path,gid,aid,date(2026,11,29),date(2026,11,29))
    event=data["events"][0]
    assert event["activity_cells"]=={"attended":"positive","second-attendee":"positive","no-show":"no_show","unselected":"not_registered"}
    published = next(r for r in c.get(listing).json()["items"] if r["id"] == eid)
    assert (published["participant_count"], published["registered_count"], published["participant_label"], published["participant_complete"]) == (2, 3, "Attended", True)
    assert event["metrics"]["registration"]["positive"]==3
    assert event["metrics"]["registration"]["negative"]==1
    # No session row or per-player registration checkbox is needed for this member.
    unselected=next(p for p in data["players"] if p["fid"]=="unselected")
    assert unselected["metrics"]["foundry"]["registration"]["negative"]==1
    assert unselected["metrics"]["foundry"]["attendance"]["negative"]==1
    assert unselected["metrics"]["foundry"]["no_shows"]==0
    assert event["metrics"]["attendance"]["rate"]==50
    assert event["metrics"]["no_shows"]==1
    assert event["metrics"]["missed_unregistered"]==1
    assert event["metrics"]["missed_registered"]==1
    assert [b["outcome"] for b in event["foundry_battles"]]==["victory","defeat"]


def test_foundry_partial_result_counts_explicit_zero_without_attesting_cycle(authenticated_client, settings):
    from app.services.analytics import report
    from datetime import date
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    aid = c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("selected","scored","unselected"):
        assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":fid,"nickname":fid}).status_code==201
    eid = c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events", json={"event_type":"foundry","occurred_on":"2026-11-29"}).json()["id"]
    root = f"/api/v1/groups/{gid}/events/{eid}"
    result = c.post(root+"/sessions", json={"session_key":"legion_2","started_at":"2026-11-29T18:00:00Z"})
    sid = result.json()["sessions"][0]["id"]
    rows=[{"fid":fid,"nickname":fid,"registration":"registered","role":"main"} for fid in ("selected","scored")]
    payload={"revision":0,"rows":rows,"registration_complete":True,"foundry_details":{"main_count":2,"substitute_count":0}}
    assert c.put(root+"/sessions/"+sid,json=payload).status_code==200
    assert publish_saved(c,root).status_code==409
    rows[0]["metrics"]={"personal_points":0}
    rows[1]["metrics"]={"personal_points":10}
    payload.update(revision=1,results_complete=True)
    assert c.put(root+"/sessions/"+sid,json=payload).status_code==200
    assert publish_saved(c,root).status_code==200
    event=report(settings.database_path,gid,aid,date(2026,11,29),date(2026,11,29))["events"][0]
    assert event["activity_cells"]=={"selected":"no_show","scored":"positive"}
    assert event["metrics"]["attendance"]["negative"]==1
    assert event["metrics"]["reliability"]["negative"]==1
    assert not event["foundry_review_complete"]


def test_canyon_registration_counts_and_draft_gate(authenticated_client, settings):
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    aid = c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    assert c.post(f"/api/v1/groups/{gid}/players", json={"fid":"main","nickname":"Main"}).status_code == 201
    eid = c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events", json={"event_type":"canyon","occurred_on":"2026-11-28"}).json()["id"]
    path = settings.database_path
    sid = event_editor.create_session(path,gid,eid,SessionCreate(session_key="legion_1",started_at="2026-11-28T17:00:00Z"))["sessions"][0]["id"]
    rows = [{"fid":"main","nickname":"Main","registration":"registered","role":"main"}]
    with pytest.raises(ValueError, match="Reviewed registration counts"):
        event_editor.save(path,gid,eid,sid,SessionSave(revision=0,rows=rows,registration_complete=True,foundry_details={"main_count":2,"substitute_count":0}))
    result = event_editor.save(path,gid,eid,sid,SessionSave(revision=0,rows=rows,registration_complete=True,foundry_details={"main_count":1,"substitute_count":0}))
    assert result["sessions"][0]["foundry_details"]["main_count"] == 1
    assert result["sessions"][0]["registration_complete"]
    with pytest.raises(ValueError, match="Registration alone must remain a draft"):
        event_editor.publish_legions(path,gid,eid,event_editor.LegionPublication(mode="partial",revisions={sid:1}))
    assert event_editor.read(path,gid,eid)["status"] == "draft"


@pytest.mark.parametrize("kind", ["foundry","canyon"])
def test_complete_ranking_missing_and_zero_are_no_show(authenticated_client,settings,kind):
    from app.services.analytics import report
    from datetime import date
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    aid=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    roster=["present","zero","missing","not-registered"]
    for fid in roster:
        assert c.post(f"/api/v1/groups/{gid}/players",json={"fid":fid,"nickname":fid}).status_code==201
    eid=c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events",json={"event_type":kind,"occurred_on":"2026-11-28"}).json()["id"]
    root=f"/api/v1/groups/{gid}/events/{eid}"
    revisions={}
    ids=[]
    for key in ("legion_1","legion_2"):
        result=c.post(root+"/sessions",json={"session_key":key,"started_at":"2026-11-28T17:00:00Z"})
        sid=next(s["id"] for s in result.json()["sessions"] if s["session_key"]==key)
        ids.append(sid)
        samples=(("present",{"personal_points":100}),("missing",{})) if key=="legion_1" else (("zero",{"personal_points":0}),)
        rows=[{"fid":fid,"nickname":fid,"registration":"registered","role":"main","metrics":metrics} for fid,metrics in samples]
        payload={"revision":0,"rows":rows,"registration_complete":True,"results_complete":key=="legion_2","foundry_details":{"main_count":len(rows),"substitute_count":0}}
        assert c.put(root+"/sessions/"+sid,json=payload).status_code==200
        revisions[sid]=1
    review={"roster":roster,"expected_sessions":2,"revisions":revisions}
    assert c.post(root+"/publish",json=review).status_code==409
    assert publish_saved(c,root).status_code==200
    partial=report(settings.database_path,gid,aid,date(2026,11,28),date(2026,11,28))
    missing=next(p for p in partial["players"] if p["fid"]=="missing")
    assert missing["metrics"][kind]["reliability"]["unknown"]==1
    assert c.post(root+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    state=c.get(root+"/editor").json()
    first=next(s for s in state["sessions"] if s["id"]==ids[0])
    payload={k:first[k] for k in ("revision","rows","registration_complete","foundry_details")}
    payload["results_complete"]=True
    assert c.put(root+"/sessions/"+ids[0],json=payload).status_code==200
    review["revisions"]={s["id"]:s["revision"] for s in c.get(root+"/editor").json()["sessions"]}
    result=complete_cycle(c,root,review)
    assert result.status_code==200,result.text
    data=report(settings.database_path,gid,aid,date(2026,11,28),date(2026,11,28))
    assert data["events"][0]["activity_cells"]=={"present":"positive","zero":"no_show","missing":"no_show","not-registered":"not_registered"}
    assert data["events"][0]["metrics"]["no_shows"]==2
    missing_rows=[r for s in result.json()["sessions"] for r in s["rows"] if r["fid"]=="missing"]
    assert len(missing_rows)==1 and missing_rows[0]["metrics"]=={}


def test_canyon_three_team_report_roundtrip_and_scope(authenticated_client,settings):
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    owner=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]
    aid=owner["id"]
    eid=c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events",json={"event_type":"canyon","occurred_on":"2026-11-28"}).json()["id"]
    root=f"/api/v1/groups/{gid}/events/{eid}"
    result=c.post(root+"/sessions",json={"session_key":"legion_2","started_at":"2026-11-28T17:00:00Z"})
    sid=next(s["id"] for s in result.json()["sessions"] if s["session_key"]=="legion_2")
    summary={"rank":2,"legion":2,"reported_at":"2026-11-28T17:59:59Z","teams":[
        {"rank":1,"state":"4276","legion":1,"tag":"MAD","name":"ManifestDestiny","score":686310},
        {"rank":2,"state":owner["state_id"],"legion":2,"tag":owner["tag"],"name":owner["name"],"score":503020},
        {"rank":3,"state":"4190","legion":1,"tag":"SMT","name":"술맛탱","score":319403}],
        "stats":[{"label":"Total Fuel Used","value":"33.8M","mvp":"CHAPO INFINITY乂","mvp_value":"3.9M"}]}
    url=root+"/sessions/"+sid
    body={"revision":0,"rows":[],"foundry_details":{"canyon_summary":summary}}
    assert c.put(url,json={**body,"foundry_details":{"canyon_summary":{**summary,"legion":1}}}).status_code==409
    wrong=[dict(t) for t in summary["teams"]]
    wrong[1]["tag"]="WRONG"
    assert c.put(url,json={**body,"foundry_details":{"canyon_summary":{**summary,"teams":wrong}}}).status_code==409
    result=c.put(url,json=body)
    assert result.status_code==200,result.text
    saved=next(s for s in c.get(root+"/editor").json()["sessions"] if s["id"]==sid)
    assert saved["foundry_details"]["canyon_summary"]==summary
    assert not saved["results_complete"]
    assert c.get(root+"/editor").json()["status"]=="draft"


@pytest.mark.parametrize("kind", ["foundry", "canyon"])
def test_single_legion_evidence_attestation_is_atomic(authenticated_client, settings, kind):
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    aid=c.get(f"/api/v1/groups/{gid}/alliances").json()["items"][0]["id"]
    for fid in ("a","b","missing"):
        assert c.post(f"/api/v1/groups/{gid}/players",json={"fid":fid,"nickname":fid}).status_code==201
    eid=c.post(f"/api/v1/groups/{gid}/alliances/{aid}/events",json={"event_type":kind,"occurred_on":"2026-11-28"}).json()["id"]
    root=f"/api/v1/groups/{gid}/events/{eid}"
    ids=[]
    for i,key in enumerate(("legion_1","legion_2")):
        response=c.post(root+"/sessions",json={"session_key":key,"started_at":"2026-11-28T17:00:00Z"})
        assert response.status_code==201,response.text
        sid=next(s["id"] for s in response.json()["sessions"] if s["session_key"]==key)
        ids.append(sid)
        fid=("a","b")[i]
        rows=[{"fid":fid,"nickname":fid,"registration":"registered","role":"main","metrics":{"personal_points":100} if i==0 else {}}]
        assert c.put(root+"/sessions/"+sid,json={"revision":0,"rows":rows,"foundry_details":{"main_count":1,"substitute_count":0}}).status_code==200
    review={"roster":["a","b","missing"],"expected_sessions":2,"revisions":dict.fromkeys(ids,1),"confirm_legion_evidence":True}
    assert complete_cycle(c,root,review).status_code==409
    draft=c.get(root+"/editor").json()
    assert draft["status"]=="draft" and all(not s["registration_complete"] and not s["results_complete"] for s in draft["sessions"])
    rows=[{"fid":"b","nickname":"b","registration":"registered","role":"main","metrics":{"personal_points":200}}]
    def save_second(revision,rows,count):
        return c.put(root+"/sessions/"+ids[1],json={"revision":revision,"rows":rows,"foundry_details":{"main_count":count,"substitute_count":0}})
    assert save_second(1,rows,2).status_code==200
    review["revisions"][ids[1]]=2
    assert complete_cycle(c,root,review).status_code==409
    conflict=rows+[{"fid":"missing","nickname":"missing","metrics":{"personal_points":50}}]
    assert save_second(2,conflict,1).status_code==200
    review["revisions"][ids[1]]=3
    assert complete_cycle(c,root,review).status_code==409
    assert save_second(3,rows,1).status_code==200
    assert complete_cycle(c,root,review).status_code==409  # stale revision
    review["revisions"][ids[1]]=4
    assert c.post(root+"/publish",json={**review,"confirm_legion_evidence":False}).status_code==409
    result=complete_cycle(c,root,review)
    assert result.status_code==200,result.text
    state=result.json()
    assert state["status"]=="published" and all(s["registration_complete"] and s["results_complete"] for s in state["sessions"])
    assert {r["fid"]:r["outcome"] for r in state["completion"]}=={"a":"positive","b":"positive","missing":"negative"}
