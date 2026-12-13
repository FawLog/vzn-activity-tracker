"""Shared publication of both legion battles; preserve recorded evidence."""
import pytest
from app.database import transaction
from test_bear_publication import fixture,DAY,report,save,create_trap
from test_member_access import MEMBER_PASSWORD,sign_in
from fastapi.testclient import TestClient


def setup_battle(c,settings,kind):
    root,aid,host=fixture(c,settings)
    res=c.post(root+f"/alliances/{aid}/events",json={"event_type":kind,"occurred_on":DAY})
    assert res.status_code==201,res.text
    event=root+"/events/"+res.json()["id"]
    l1=create_trap(c,event,"legion_1",aid)
    l2=create_trap(c,event,"legion_2",aid)
    return root,event,aid,host,l1,l2


def row(fid,points=None,role="main",**extra):
    return {"fid":fid,"nickname":fid,"registration":"registered","role":role,
            **({"metrics":{"personal_points":points}} if points is not None else {}),**extra}


def payload(editor,**extra):
    return {"mode":"partial","revisions":{s["id"]:s["revision"] for s in editor["sessions"]},**extra}


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_legion_complete_one_attestation_and_separate_obligations(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    first=[row("present",100),row("absent",role="substitute")]
    save(c,event,l1,first,foundry_details={"main_count":1,"substitute_count":1})
    second=[row("unknown")]
    editor=save(c,event,l2,second,foundry_details={"main_count":1,"substitute_count":0})
    p=payload(editor,mode="complete",roster=["present","absent","unknown","excused","no-duty"],
              excused=["excused"],no_duty=["no-duty"],empty_rankings=[l2["id"]])
    for change in ({"empty_rankings":[]},{"empty_rankings":[l1["id"],l2["id"]]},
                   {"empty_rankings":[l2["id"],l2["id"]]},
                   {"revisions":{l1["id"]:0,l2["id"]:1}},
                   {"roster":p["roster"]+["visitor"]},
                   {"roster":["present","unknown","excused","no-duty"]},
                   {"excused":["present"]},{"mode":"partial"}):
        res=c.post(event+"/publish-legions",json={**p,**change})
        assert res.status_code==409,res.text
        assert c.get(event+"/editor").json()==editor
    assert c.post(event+"/publish-legions",json=p,headers={"X-CSRF-Token":"wrong"}).status_code==403
    result=c.post(event+"/publish-legions",json=p)
    assert result.status_code==200,result.text
    data=result.json()
    assert data["status"]=="published"
    assert all(s["registration_complete"] and s["results_complete"] and s["revision"]==2 for s in data["sessions"])
    assert [s["rows"] for s in data["sessions"]]==[s["rows"] for s in editor["sessions"]]
    result=report(c,root)
    assert result["activity_cells"]=={"present":"positive","absent":"no_show","unknown":"no_show","excused":"excused","no-duty":"excused"}
    assert result["participation"]["registration"]["positive"]==3
    assert result["participation"]["attendance"]["positive"]==1
    assert result["participation"]["attendance"]["negative"]==2
    assert result["metrics"]["no_shows"]==2
    assert result["metrics"]["personal_points"]["total"]=="100"
    assert c.post(event+"/publish-legions",json=p).status_code==409


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_partial_accepts_initialized_empty_legion_but_not_registration_only(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    rows=[row("present"),row("absent")]
    editor=save(c,event,l1,rows,foundry_details={"main_count":2,"substitute_count":0})
    p=payload(editor)
    assert c.post(event+"/publish-legions",json=p).status_code==409
    assert c.get(event+"/editor").json()==editor
    l1=next(s for s in editor["sessions"] if s["id"]==l1["id"])
    editor=save(c,event,l1,[row("present",100),row("absent")],foundry_details={"main_count":2,"substitute_count":0})
    assert c.post(event+"/publish-legions",json=p).status_code==409
    p=payload(editor)
    result=c.post(event+"/publish-legions",json=p)
    assert result.status_code==200,result.text
    data=result.json()
    assert data["completion"]==[] and data["status"]=="published"
    assert data["sessions"]==editor["sessions"]
    assert report(c,root)["activity_cells"]=={"present":"positive","absent":"unknown"}
    assert report(c,root)["metrics"]["no_shows"]==0


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_complete_rejects_bad_counts_rank_only_and_conflicting_history(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    save(c,event,l2,[row("no-duty")],foundry_details={"main_count":1,"substitute_count":0})
    for rows,counts in (([row("present",100)],{"main_count":2,"substitute_count":0}),
                        ([row("present",100),row("absent",metrics={"rank":2})],{"main_count":2,"substitute_count":0}),
                        ([row("present",100,metrics={"personal_points":100,"rank":41})],{"main_count":1,"substitute_count":0}),
                        ([row("present",100,metrics={"personal_points":100,"rank":1}),row("absent",50,metrics={"personal_points":50,"rank":1})],{"main_count":2,"substitute_count":0}),
                        ([row("present",100),row("absent",attendance="confirmed_present")],{"main_count":2,"substitute_count":0})):
        editor=save(c,event,l1,rows,foundry_details=counts)
        p=payload(editor,mode="complete",roster=["present","absent","no-duty"],empty_rankings=[l2["id"]])
        res=c.post(event+"/publish-legions",json=p)
        assert res.status_code==409,res.text
        assert c.get(event+"/editor").json()==editor
        l1=next(s for s in editor["sessions"] if s["id"]==l1["id"])
    editor=save(c,event,l1,[row("present",100)],foundry_details={"main_count":1,"substitute_count":0})
    with transaction(settings.database_path) as db:
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('absent',?,?,'2090-05-02','manual')",(root.rsplit("/",1)[1],host))
    editor=c.get(event+"/editor").json()
    assert editor["historical_conflicts"]==["absent"]
    p=payload(editor,mode="complete",roster=["present","absent","no-duty"],empty_rankings=[l2["id"]])
    assert c.post(event+"/publish-legions",json=p).status_code==409
    assert c.get(event+"/editor").json()==editor


def test_member_cannot_publish_legions(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    editor=save(c,event,l1,[row("present",100)],foundry_details={"main_count":1,"substitute_count":0})
    assert c.put("/api/v1/admin/member-access",json={"group_id":root.rsplit("/",1)[1],"password":MEMBER_PASSWORD}).status_code==200
    with TestClient(c.app) as member:
        login=sign_in(member,MEMBER_PASSWORD)
        assert login.status_code==200,login.text
        member.headers["X-CSRF-Token"]=login.json()["csrf_token"]
        assert member.post(event+"/publish-legions",json=payload(editor)).status_code==403
    assert c.get(event+"/editor").json()==editor


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_duplicate_legion_assignment_requires_reconciliation(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    save(c,event,l1,[row("present",100)],foundry_details={"main_count":1,"substitute_count":0})
    editor=save(c,event,l2,[row("present")],foundry_details={"main_count":1,"substitute_count":0})
    for mode in ("partial","complete"):
        extra={} if mode=="partial" else {"roster":["present"],"empty_rankings":[l2["id"]]}
        response=c.post(event+"/publish-legions",json=payload(editor,mode=mode,**extra))
        assert response.status_code==409,response.text
        assert "both legions" in response.text
        assert c.get(event+"/editor").json()==editor


@pytest.mark.parametrize("kind",["foundry","canyon"])
@pytest.mark.parametrize("points",[100,0])
def test_results_without_registration_block_both_modes_until_manual_correction(authenticated_client,settings,kind,points):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    # OCR results may be imported before registration is corrected.
    editor=save(c,event,l1,[row("present",points,role=None,registration="unknown")],foundry_details={"main_count":1,"substitute_count":0})
    for mode in ("partial","complete"):
        extra={} if mode=="partial" else {"roster":["present"],"empty_rankings":[l2["id"]]}
        response=c.post(event+"/publish-legions",json=payload(editor,mode=mode,**extra))
        assert response.status_code==409,response.text
        assert "legion_1: present (FID present)" in response.text
        assert c.get(event+"/editor").json()==editor
    l1=next(s for s in editor["sessions"] if s["id"]==l1["id"])
    corrected=save(c,event,l1,[row("present",points)],foundry_details={"main_count":1,"substitute_count":0})
    # Canyon partial publication requires positive points or verified attendance.
    if kind=="canyon" and points==0:
        l1=next(s for s in corrected["sessions"] if s["id"]==l1["id"])
        corrected=save(c,event,l1,[row("present",points)],foundry_details={"main_count":1,"substitute_count":0},attendance_complete=True)
    response=c.post(event+"/publish-legions",json=payload(corrected))
    assert response.status_code==200,response.text
    assert response.json()["sessions"]==corrected["sessions"]


@pytest.mark.parametrize("kind",["foundry","canyon"])
def test_automatic_publication_derives_missing_mail_counts(authenticated_client,settings,kind):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,kind)
    save(c,event,l1,[row("present",100),row("absent",role="substitute")])
    editor=save(c,event,l2,[row("excused",200)],foundry_details={"main_count":2})
    args=dict(mode="complete",automatic=True,roster=["present","absent","excused","no-duty"])
    assert c.post(event+"/publish-legions",json=payload(editor,**args)).status_code==409
    assert c.get(event+"/editor").json()==editor
    l2=next(s for s in editor["sessions"] if s["id"]==l2["id"])
    editor=save(c,event,l2,[row("excused",200)],foundry_details={"main_count":1})
    res=c.post(event+"/publish-legions",json=payload(editor,**args))
    assert res.status_code==200,res.text
    data=res.json()
    assert [s["rows"] for s in data["sessions"]]==[s["rows"] for s in editor["sessions"]]
    result=report(c,root)
    assert result["activity_cells"]=={"present":"positive","absent":"no_show","excused":"positive","no-duty":"not_registered"}
    assert result["metrics"]["no_shows"]==1
    assert result["metrics"]["personal_points"]["total"]=="300"


def test_foundry_zero_corrects_stale_presence_and_partial_report_counts_only_known_no_shows(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    save(c,event,l1,[row("present",100),row("absent",15,attendance="confirmed_present"),row("unknown")])
    current=next(s for s in c.get(event+"/editor").json()["sessions"] if s["id"]==l1["id"])
    editor=save(c,event,current,[row("present",100),row("absent",0,attendance="confirmed_present"),row("unknown")])
    draft={r["fid"]:r for s in editor["sessions"] for r in s["rows"]}
    assert draft["absent"]["attendance"]=="confirmed_absent"
    assert draft["unknown"]["attendance"]=="unknown"
    published=c.post(event+"/publish-legions",json=payload(editor))
    assert published.status_code==200,published.text
    result=report(c,root)
    assert result["activity_cells"]=={"present":"positive","absent":"no_show","unknown":"unknown"}
    assert result["metrics"]["no_shows"]==1


def test_foundry_officer_can_confirm_one_registered_absence_without_fabricating_points(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    editor=save(c,event,l1,[row("present",100),row("absent",attendance="confirmed_absent")])
    published=c.post(event+"/publish-legions",json=payload(editor))
    assert published.status_code==200,published.text
    saved=next(r for s in published.json()["sessions"] for r in s["rows"] if r["fid"]=="absent")
    assert saved["metrics"]=={} and saved["attendance"]=="confirmed_absent"
    assert report(c,root)["activity_cells"]["absent"]=="no_show"


def test_foundry_complete_publish_repairs_legacy_zero_presence_in_draft(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    save(c,event,l1,[row("present",100),row("absent",0)],foundry_details={"main_count":2,"substitute_count":0})
    editor=save(c,event,l2,[row("unknown",200)],foundry_details={"main_count":1,"substitute_count":0})
    with transaction(settings.database_path) as db:
        db.execute("UPDATE event_session_roster SET attendance='confirmed_present' WHERE session_id=? AND player_fid='absent'",(l1["id"],))
    published=c.post(event+"/publish-legions",json=payload(editor,mode="complete",roster=["present","absent","unknown"]))
    assert published.status_code==200,published.text
    saved=next(r for s in published.json()["sessions"] for r in s["rows"] if r["fid"]=="absent")
    assert saved["metrics"]=={"personal_points":0} and saved["attendance"]=="confirmed_absent"
    assert report(c,root)["activity_cells"]["absent"]=="no_show"
