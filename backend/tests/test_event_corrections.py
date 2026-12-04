"""Published records stay live until the replacement transaction commits."""
import pytest
from app.database import transaction
from publication_helpers import publish_saved
from test_legion_publication import setup_battle,row,payload
from test_bear_publication import fixture,create_event,create_trap,save,report,payload as bear_payload,row as bear_row
from test_single_publication import setup_event,row as single_row


def start(c,event):
    response=c.post(event+"/manage",json={"action":"correct","confirmed":True})
    assert response.status_code==200,response.text
    return event.rsplit("/",1)[0]+"/"+response.json()["event_id"]


def test_single_correction_stays_private_and_replaces_results_atomically(authenticated_client,settings):
    c=authenticated_client
    root,event,original_session,_=setup_event(c,settings,"alliance_mobilization")
    initial=[single_row("registered",metrics={"points":100}),single_row("missing",metrics={"points":0})]
    roster=["registered","missing"]
    res=c.post(event+"/publish-single",json={"session_id":original_session["id"],"revision":original_session["revision"],"mode":"complete","rows":initial,"roster":roster})
    assert res.status_code==200,res.text
    initial_live=res.json()
    corrected=start(c,event)
    assert c.get(corrected).json()["correction_of"]==initial_live["event_id"]
    assert start(c,event)==corrected
    state=c.get(corrected+"/editor").json()
    assert state["previous_publication"]["roster"]==sorted(roster)
    session=state["sessions"][0]
    assert session["id"]!=original_session["id"]
    edited=[{**entry,"metrics":{"points":125}} if entry["fid"]=="registered" else entry for entry in session["rows"]]
    state=save(c,corrected,session,edited)
    assert c.get(event+"/editor").json()==initial_live
    result=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"]
    assert [r["id"] for r in result]==[initial_live["event_id"]]
    assert result[0]["contribution_points"]["registered"]=="100"
    assert c.get(root+"/overview").json()["events"]==1
    assert publish_saved(c,corrected).status_code==409
    assert c.get(event+"/editor").json()==initial_live
    res=publish_saved(c,corrected,mode="complete",roster=roster)
    assert res.status_code==200,res.text
    assert res.json()["event_id"]==initial_live["event_id"]
    assert res.json()["sessions"][0]["id"]==original_session["id"]
    assert c.get(corrected).status_code==404
    result=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"]
    assert [r["id"] for r in result]==[initial_live["event_id"]]
    assert result[0]["contribution_points"]["registered"]=="125"


def test_discard_correction_leaves_published_bear_snapshot_unchanged(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    first=create_trap(c,event,"trap_1",aid)
    second=create_trap(c,event,"trap_2",host)
    save(c,event,first,[bear_row("present",100)])
    state=save(c,event,second,[bear_row("present",100)])
    res=c.post(event+"/publish-bear",json=bear_payload(state,mode="complete",expected_keys=["trap_1","trap_2"],roster=["present","absent"]))
    assert res.status_code==200,res.text
    initial_live=res.json()
    corrected=start(c,event)
    draft=c.get(corrected+"/editor").json()
    assert draft["completion"]==initial_live["completion"]
    assert draft["previous_publication"]["mode"]=="complete"
    assert report(c,root)["metrics"]["attendance"]["negative"]==1
    assert c.post(corrected+"/manage",json={"action":"discard_correction","confirmed":True}).json()["event_id"]==initial_live["event_id"]
    assert c.get(corrected).status_code==404
    assert c.get(event+"/editor").json()==initial_live


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_legion_correction_keeps_original_sessions_and_rejects_stale_source(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    save(c,event,l1,[row("present",100)],foundry_details={"main_count":1,"substitute_count":0})
    draft=save(c,event,l2,[row("unknown")],foundry_details={"main_count":1,"substitute_count":0})
    roster=["present","absent","unknown"]
    res=c.post(event+"/publish-legions",json=payload(draft,mode="complete",roster=roster,empty_rankings=[l2["id"]]))
    assert res.status_code==200,res.text
    corrected=start(c,event)
    draft=c.get(corrected+"/editor").json()
    corrected_l1=draft["sessions"][0]
    state=save(c,corrected,corrected_l1,[{**entry,"metrics":{"personal_points":125}} if entry["fid"]=="present" else entry for entry in corrected_l1["rows"]],registration_complete=True,foundry_details=corrected_l1["foundry_details"])
    with transaction(settings.database_path) as db:
        db.execute("UPDATE event_sessions SET revision=revision+1 WHERE id=?", (l1["id"],))
    res=c.post(corrected+"/publish-legions",json=payload(state,mode="complete",roster=roster))
    assert res.status_code==409,res.text
    assert "Published event changed" in res.text
    assert c.get(corrected+"/editor").json()==state
    assert report(c,root)["metrics"]["personal_points"]["total"]=="100"


def test_linked_championship_correction_keeps_calendar_and_member_results(authenticated_client,settings):
    from fastapi.testclient import TestClient
    from test_api import create_onboarded_group
    from test_member_access import MEMBER_PASSWORD,sign_in
    c=authenticated_client
    gid=create_onboarded_group(c)["id"]
    root="/api/v1/groups/"+gid
    aid=c.get(root+"/alliances").json()["items"][0]["id"]
    for fid in ("first","second"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=?", (aid,gid))
    occurrence=c.post(root+"/calendar",json={"event_type":"alliance_championship","scope":"alliance","alliance_id":aid,"state_id":"1001","starts_at":"2026-11-27","precision":"date"}).json()["items"][0]
    calendar=root+"/calendar/"+occurrence["id"]
    link=c.post(calendar+"/draft",json={"revision":1,"confirmed":True}).json()["linked"]
    event=root+"/events/"+link["id"]
    session=c.get(event+"/editor").json()["sessions"][0]
    roster=["first","second"]
    first=[single_row("first",registration="registered"),single_row("second",registration="not_registered")]
    res=c.post(event+"/publish-single",json={"session_id":session["id"],"revision":session["revision"],"mode":"complete","rows":first,"roster":roster,"expected_registered":1})
    assert res.status_code==200,res.text
    assert c.put("/api/v1/admin/member-access",json={"group_id":gid,"password":MEMBER_PASSWORD}).status_code==200
    viewer=TestClient(c.app)
    assert sign_in(viewer,MEMBER_PASSWORD).status_code==200
    interval="/analytics?start=2026-11-26&end=2026-11-28"
    original_stats=viewer.get(root+interval).json()["events"][0]["activity_cells"]
    original_calendar=c.get(calendar+"/event-link").json()
    original_view=viewer.get(event+"/editor").json()
    corrected=start(c,event)
    draft=c.get(corrected+"/editor").json()
    session_draft=draft["sessions"][0]
    second=[single_row("first",registration="not_registered"),single_row("second",registration="registered")]
    assert viewer.get(corrected).status_code==404
    assert viewer.get(corrected+"/editor").status_code==404
    assert viewer.get(event+"/editor").json()==original_view
    assert viewer.get(root+interval).json()["events"][0]["activity_cells"]==original_stats
    assert c.get(calendar+"/event-link").json()==original_calendar
    stale_ui=c.post(event+"/manage",json={"action":"reopen","confirmed":True})
    assert stale_ui.status_code==200,stale_ui.text
    assert stale_ui.json()["event_id"]==corrected.rsplit("/",1)[1]
    assert c.get(event).json()["status"]=="published"
    assert c.get(event+"/editor").json()["event_id"]==link["id"]
    assert c.post(event+"/manage",json={"action":"unpublish","confirmed":True}).status_code==409
    res=c.post(corrected+"/publish-single",json={"session_id":session_draft["id"],"revision":session_draft["revision"],"mode":"complete","rows":second,"roster":roster,"expected_registered":1})
    assert res.status_code==200,res.text
    assert res.json()["event_id"]==link["id"]
    assert res.json()["sessions"][0]["id"]==session["id"]
    new_calendar=c.get(calendar+"/event-link").json()
    assert new_calendar["linked"]["id"]==link["id"]
    assert new_calendar["revision"]==original_calendar["revision"]+1
    assert c.get(corrected).status_code==404
    events=viewer.get(root+interval).json()["events"]
    assert [entry["id"] for entry in events]==[link["id"]]
    assert events[0]["activity_cells"]!=original_stats
    assert {r["fid"]:r["registration"] for r in viewer.get(event+"/editor").json()["sessions"][0]["rows"]}=={"first":"not_registered","second":"registered"}
