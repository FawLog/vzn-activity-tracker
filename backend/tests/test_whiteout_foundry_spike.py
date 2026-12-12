import pytest
from app.database import connection
from whiteout_foundry_spike import SourceInbox, parse_foundry_window

def test_observed_foundry_format_and_year_rollover():
    assert parse_foundry_window("7 Dec 00:00 – 13 Dec 24:00","2026-12-12")==(
        "2026-12-07T00:00Z","2026-12-14T00:00Z")
    assert parse_foundry_window("28 Dec 2026 00:00 – 3 Jan 2027 24:00","2026-12-31")==(
        "2026-12-28T00:00Z","2027-01-04T00:00Z")
    assert parse_foundry_window("28 Dec 00:00 – 3 Jan 24:00","2027-01-01")==(
        "2026-12-28T00:00Z","2027-01-04T00:00Z")
    with pytest.raises(ValueError):
        parse_foundry_window("7 Dec 00:00 – 13 Dec 24:15","2026-12-12")

def test_foundry_import_does_not_duplicate_or_touch_officer_work(authenticated_client,settings):
    c=authenticated_client
    onboard=c.post("/api/v1/onboarding/groups",json={"name":"Foundry pilot","primary_alliance_name":"Pilot","primary_alliance_tag":"PLT","primary_alliance_state_id":"4284"})
    assert onboard.status_code in (200,201),onboard.text
    root=f"/api/v1/groups/{onboard.json()['id']}"
    aid=c.get(root+"/alliances").json()["items"][0]["id"]
    inbox=SourceInbox()
    when="7 Dec 00:00 – 13 Dec 24:00"
    assert inbox.refresh(when,"2090-12-12")=="new"
    assert inbox.snapshot()==(1,"2090-12-07T00:00Z","2090-12-14T00:00Z",None,None,None)
    common={"event_type":"foundry","scope":"alliance","alliance_id":aid,"state_id":"4284","precision":"date","confidence":"estimated"}
    phases=[{**common,"phase":phase,"starts_at":start,"ends_at":end} for phase,start,end in [
        ("Voting","2090-12-07","2090-12-09"),
        ("Registration","2090-12-09","2090-12-11"),
        ("Matchmaking","2090-12-11","2090-12-13"),
        ("Legion 1","2090-12-13",None),
        ("Legion 2","2090-12-13",None),
    ]]
    res=c.post(root+"/calendar/cycles",json={"kind":"foundry","request_key":"spike-foundry-cycle-001","phases":phases})
    assert res.status_code==201,res.text
    rows=res.json()["items"]
    cycle_id=rows[0]["cycle_id"]
    assert inbox.snapshot()[3] is None
    inbox.link(cycle_id)
    eid=None
    for i,clock in ((3,"19:00"),(4,"14:00")):
        path=root+"/calendar/"+rows[i]["id"]
        edit=c.put(path,json={**phases[i],"precision":"minute","starts_at":"2090-12-13T"+clock+"Z","confidence":"confirmed","revision":rows[i]["revision"]})
        assert edit.status_code==200,edit.text
        draft=c.post(path+"/start-entry",json={"revision":2,"confirmed":True})
        assert draft.status_code==200,draft.text
        link=draft.json()["linked"]
        assert eid in (None,link["id"])
        eid=link["id"]
        sid=link["session_id"]
        player=f"pilot-{i}"
        create=c.post(root+"/players",json={"fid":player,"nickname":player})
        assert create.status_code==201,create.text
        editor=root+"/events/"+eid
        state=c.get(editor+"/editor").json()
        session=next(s for s in state["sessions"] if s["id"]==sid)
        saved=c.put(editor+"/sessions/"+sid,json={"revision":session["revision"],"roster_complete":True,"attendance_complete":True,"rows":[{"fid":player,"nickname":player,"eligibility":"confirmed","registration":"registered","role":"main","attendance":"confirmed_present","metrics":{"personal_points":123}}]})
        assert saved.status_code==200,saved.text
    original_cycle=c.get(root+"/calendar/cycles/"+cycle_id).json()
    original_result=c.get(editor+"/editor").json()
    assert [s["rows"][0]["fid"] for s in original_result["sessions"]]==["pilot-3","pilot-4"]
    assert {r["phase"]:r["starts_at"] for r in original_cycle["items"] if r["phase"].startswith("Legion")}=={"Legion 1":"2090-12-13T19:00Z","Legion 2":"2090-12-13T14:00Z"}
    assert inbox.refresh(when,"2090-12-13")=="unchanged"
    assert inbox.refresh("7 Dec 00:00 – 14 Dec 24:00","2090-12-13")=="review"
    assert inbox.refresh(None,"2090-12-13")=="unavailable"
    assert inbox.snapshot()==(1,"2090-12-07T00:00Z","2090-12-14T00:00Z",cycle_id,"2090-12-07T00:00Z","2090-12-15T00:00Z")
    assert c.get(root+"/calendar/cycles/"+cycle_id).json()==original_cycle
    assert c.get(editor+"/editor").json()==original_result
    with connection(settings.database_path) as db:
        assert db.execute("SELECT count(*) FROM calendar_cycles").fetchone()[0]==1
        assert db.execute("SELECT count(*) FROM events WHERE event_type='foundry'").fetchone()[0]==1
        assert db.execute("SELECT count(*) FROM event_sessions WHERE event_id=?",(eid,)).fetchone()[0]==2
