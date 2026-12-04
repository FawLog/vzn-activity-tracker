"""Fail-closed publication and historical correction regression tests."""
import pytest
from app.database import transaction
from publication_helpers import publish_saved
from test_legion_publication import setup_battle,row,payload
from test_bear_publication import fixture,create_event,create_trap,save,report,payload as bear_payload,row as bear_row
from test_single_publication import setup_event,row as single_row


@pytest.mark.parametrize("kind",["alliance_championship","alliance_mobilization","foundry","canyon","bear_trap"])
def test_legacy_publication_never_mutates_draft(authenticated_client,settings,kind):
    c=authenticated_client
    if kind in ("foundry","canyon"):
        _,event,_,_,l1,_=setup_battle(c,settings,kind)
        draft=save(c,event,l1,[row("present",100)],foundry_details={"main_count":1,"substitute_count":0})
    elif kind=="bear_trap":
        root,aid,host=fixture(c,settings)
        event=create_event(c,root,aid)
        trap=create_trap(c,event,"trap_1",host)
        draft=save(c,event,trap,[bear_row("present",100)])
    else:
        _,event,s,_=setup_event(c,settings,kind)
        draft=save(c,event,s,[single_row("registered",registration="registered")] if kind=="alliance_championship" else [single_row("registered",metrics={"points":100})])
    for url,body in ((event+"/publish",None),(event+"/publish?bear_cycle_complete=true",None),
                     (event+"/publish",{"roster":["present"],"revisions":{s["id"]:s["revision"] for s in draft["sessions"]},"expected_sessions":len(draft["sessions"]),"confirm_legion_evidence":True})):
        response=c.post(url,**({"json":body} if body is not None else {}))
        assert response.status_code==409,response.text
        assert "Legacy publication retired" in response.text
        assert c.get(event+"/editor").json()==draft


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_republish_corrected_legion_preserves_roster_and_unrelated_outcomes(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    save(c,event,l1,[row("present",100),row("absent",role="substitute")],foundry_details={"main_count":1,"substitute_count":1})
    draft=save(c,event,l2,[row("unknown")],foundry_details={"main_count":1,"substitute_count":0})
    roster=["present","absent","unknown","excused","no-duty"]
    reviewed=payload(draft,mode="complete",roster=roster,excused=["excused"],no_duty=["no-duty"],empty_rankings=[l2["id"]])
    res=c.post(event+"/publish-legions",json=reviewed)
    assert res.status_code==200,res.text
    before=res.json()
    cells=report(c,root)["activity_cells"]
    assert c.post(event+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    draft=c.get(event+"/editor").json()
    assert draft["previous_publication"]=={"mode":"complete","roster":sorted(roster),"expected_registered":None}
    assert draft["completion"]==before["completion"]
    assert c.post(event+"/publish-legions",json=payload(draft)).status_code==409
    assert c.get(event+"/editor").json()==draft
    s=draft["sessions"][0]
    corrected=[{**r,"metrics":{"personal_points":125}} if r["fid"]=="present" else r for r in s["rows"]]
    state=save(c,event,s,corrected,registration_complete=True,foundry_details=s["foundry_details"])
    assert state["previous_publication"]==draft["previous_publication"]
    assert c.post(event+"/publish-legions",json=reviewed).status_code==409
    assert c.get(event+"/editor").json()==state
    res=c.post(event+"/publish-legions",json=payload(state,mode="complete",roster=roster,excused=["excused"],no_duty=["no-duty"]))
    assert res.status_code==200,res.text
    assert res.json()["completion"]==before["completion"]
    assert report(c,root)["activity_cells"]==cells
    assert report(c,root)["metrics"]["personal_points"]["total"]=="125"
    # A replay of the pre-publication request cannot mutate a published event.
    assert c.post(event+"/publish-legions",json=payload(state,mode="complete",roster=roster)).status_code==409
    assert c.get(event+"/editor").json()==res.json()


def test_single_complete_retains_exact_roster_after_draft_save(authenticated_client,settings):
    c=authenticated_client
    root,event,s,_=setup_event(c,settings,"alliance_mobilization")
    roster=["registered","missing"]
    rows=[single_row("registered",metrics={"points":100}),single_row("missing",metrics={"points":0}),single_row("excused",eligibility="no_duty")]
    request={"session_id":s["id"],"revision":s["revision"],"mode":"complete","rows":rows,"roster":roster}
    r=c.post(event+"/publish-single",json=request)
    assert r.status_code==200,r.text
    assert c.post(event+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    draft=c.get(event+"/editor").json()
    assert draft["previous_publication"]=={"mode":"complete","roster":sorted(roster),"expected_registered":None}
    s=draft["sessions"][0]
    corrected=[{**row,"metrics":{"points":125}} if row["fid"]=="registered" else row for row in s["rows"]]
    state=save(c,event,s,corrected)
    assert state["previous_publication"]==draft["previous_publication"]
    assert publish_saved(c,event).status_code==409
    assert c.get(event+"/editor").json()==state
    r=publish_saved(c,event,mode="complete",roster=roster)
    assert r.status_code==200,r.text
    data=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert data["contribution_points"]=={"registered":"125","missing":"0"}
    assert data["contribution_complete"]


def test_bear_complete_downgrade_requires_explicit_request_and_no_negative_snapshot(authenticated_client,settings):
    c=authenticated_client
    root,aid,host=fixture(c,settings)
    event=create_event(c,root,aid)
    first=create_trap(c,event,"trap_1",aid)
    second=create_trap(c,event,"trap_2",host)
    save(c,event,first,[bear_row("present",100)])
    state=save(c,event,second,[bear_row("present",100)])
    r=c.post(event+"/publish-bear",json=bear_payload(state,mode="complete",expected_keys=["trap_1","trap_2"],roster=["present","absent"]))
    assert r.status_code==200,r.text
    assert c.post(event+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    draft=c.get(event+"/editor").json()
    assert draft["previous_publication"]["mode"]=="complete"
    assert c.post(event+"/publish-bear",json=bear_payload(draft)).status_code==409
    assert c.get(event+"/editor").json()==draft
    r=c.post(event+"/publish-bear",json=bear_payload(draft,allow_downgrade=True))
    assert r.status_code==200,r.text
    assert not r.json()["bear_cycle_complete"]
    assert all(r["outcome"]=="positive" and not r["roster_member"] for r in r.json()["completion"])
    assert report(c,root)["metrics"]["attendance"]["negative"]==0
    with transaction(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM audit_log WHERE entity_id=? AND action='publication_downgraded'",(event.rsplit("/",1)[1],)).fetchone()[0]==1
